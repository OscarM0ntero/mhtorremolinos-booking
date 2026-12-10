import express from 'express';
import path, { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import {
	AngularNodeAppEngine,
	createNodeRequestHandler,
	isMainModule,
	writeResponseToNodeResponse
} from '@angular/ssr/node';

import { sincronizarIcal } from './icalSync.js';
import { asegurarCalendario, mantenerCalendario } from './api/utils/calendario.js';

import contenidoRouter from './api/contenido.routes.js';
import disponibilidadRoutes from './api/disponibilidad.routes.js';
import loginRouter from './api/login.routes.js';
import usuariosRouter from './api/usuarios.routes.js';
import reservasRouter from './api/reservas.routes.js';
import imagenesRouter from './api/imagenes.routes.js';
import contactRouter from './api/contact.routes.js';
import icalRouter from './api/ical.routes.js';
import configuracionRouter from './api/configuracion.routes.js';
import resenasRouter from './api/resenas.routes.js';
import stripeRouter, { reconciliarReservasPendientes } from './api/stripe.routes.js';
import { registrarLectorTraducciones } from './app/traducciones-ssr.js';
import { pool } from './db.js';
import { obtenerVariante } from './api/utils/image-variants.js';

const app = express();

// The only proxy in front of this process (cloudflared) connects from localhost. Trusting
// loopback makes req.ip the visitor's address taken from X-Forwarded-For, so the per-IP rate
// limits in reservas.routes.ts apply per visitor instead of to everyone at once as 127.0.0.1.
// A client cannot spoof it: Express walks X-Forwarded-For from the right and stops at the
// first untrusted hop, which is the address the proxy saw.
app.set('trust proxy', 'loopback');

// Since Angular 20, @angular/ssr validates the Host header against an allowlist to
// close an SSRF hole. That list starts EMPTY: without configuring it, *no* request
// passes the check and the engine falls back to client-side rendering, logging
// "Header host ... is not allowed" — SSR switches off silently and, as the message itself
// warns, a future major will return a 400 instead.
//
// The hosts are declared in angular.json (architect > build > options > security >
// allowedHosts) and travel in the build manifest, so they do not need repeating here:
// the engine merges that list with the NG_ALLOWED_HOSTS environment variable, which adds
// a test domain from .env without rebuilding.
//
// A reverse proxy sits in front of this process. The default value of
// trustProxyHeaders already accepts x-forwarded-host and x-forwarded-proto, and that forwarded host
// is validated against the same list, so it does not need changing.
const angularApp = new AngularNodeAppEngine();

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const rootFolder = path.resolve(serverDistFolder, '..');
const browserDistFolder = resolve(serverDistFolder, '../browser');

// Translations for the SSR: read from disk, not over HTTP.
//
// The server render used to request the .json files from https://www.mhtorremolinos.com/assets/i18n/,
// i.e. the server went out to the public network against itself on every page: slow, and if the
// domain did not respond the HTML came out untranslated. The files are right here, in
// dist/mhtorremolinos-booking/browser/assets/i18n/, so they are read from disk and cached in memory.
const carpetaTraducciones = path.join(browserDistFolder, 'assets/i18n');
const traduccionesEnMemoria = new Map<string, Record<string, unknown> | null>();

registrarLectorTraducciones((idioma) => {
	// The application decides the language ('es', 'en', 'de', 'no'), but a path is never
	// built from anything other than a two-letter code.
	if (!/^[a-z]{2}$/.test(idioma)) return null;

	if (!traduccionesEnMemoria.has(idioma)) {
		const fichero = path.join(carpetaTraducciones, `${idioma}.json`);
		try {
			traduccionesEnMemoria.set(idioma, JSON.parse(fs.readFileSync(fichero, 'utf-8')));
		} catch (error) {
			console.error(`[SSR] Could not read ${fichero}:`, error);
			traduccionesEnMemoria.set(idioma, null);
		}
	}

	return traduccionesEnMemoria.get(idioma) ?? null;
});

// robots.txt and sitemap.xml. Until now both addresses fell through to the Angular app and
// answered 200 with the home page as HTML, which crawlers read as an invalid robots.txt.
const URL_PUBLICA = (process.env['BASE_URL'] || 'https://www.mhtorremolinos.com').replace(/\/+$/, '');
const PAGINAS_PUBLICAS = ['/', '/apartamento', '/galeria', '/localizacion', '/reservar', '/contacto', '/legal'];

app.get('/robots.txt', (_req, res) => {
	res.type('text/plain').set('Cache-Control', 'public, max-age=86400').send([
		'User-agent: *',
		'Disallow: /admin',
		'Disallow: /iniciar-sesion',
		'Disallow: /reserva/',
		'Disallow: /api/',
		'',
		`Sitemap: ${URL_PUBLICA}/sitemap.xml`,
		'',
	].join('\n'));
});

app.get('/sitemap.xml', (_req, res) => {
	const urls = PAGINAS_PUBLICAS.map(ruta => `  <url><loc>${URL_PUBLICA}${ruta}</loc></url>`).join('\n');
	res.type('application/xml').set('Cache-Control', 'public, max-age=86400').send(
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
	);
});

// Resized WebP copies of the uploaded photos: /uploads/w/<width>/<file> (see image-variants.ts).
// If ImageMagick fails the visitor is sent to the original, so a photo is never missing.
app.get('/uploads/w/:ancho/:archivo', async (req, res) => {
	const { ancho, archivo } = req.params;
	try {
		const variante = await obtenerVariante(archivo, Number(ancho));
		if (!variante) {
			res.sendStatus(404);
			return;
		}
		// 30 days, as the originals: a photo replaced under the same name is regenerated,
		// and a returning visitor picks it up within that time
		res.set('Cache-Control', 'public, max-age=2592000');
		res.type('image/webp');
		res.sendFile(variante);
	} catch (error) {
		console.error(`[uploads] Could not resize ${archivo} to ${ancho}px:`, error);
		res.set('Cache-Control', 'no-store');
		res.redirect(302, `/uploads/${encodeURIComponent(archivo)}`);
	}
});

// If a .jpg/.png thumbnail is requested and a .webp version exists, serve that instead
const uploadsDir = path.join(process.cwd(), 'uploads');
app.use('/uploads', (req, res, next) => {
    if (req.path.match(/t\.(jpg|jpeg|png)$/i)) {
        const webpPath = path.join(uploadsDir, req.path.replace(/\.[^.]+$/, '.webp'));
        if (fs.existsSync(webpPath)) {
            res.set('Content-Type', 'image/webp');
            res.set('Cache-Control', 'public, max-age=2592000');
            return res.sendFile(webpPath);
        }
    }
    next();
});

app.use('/uploads', express.static(uploadsDir, {
    maxAge: '30d',
    immutable: false
}));

// Stripe is mounted before the JSON parser: the webhook needs the raw body to verify the signature
app.use('/api/stripe', stripeRouter);

// Middleware to parse JSON bodies
app.use(express.json());

// Backend routes
app.use('/api/contenido', contenidoRouter);
app.use('/api/disponibilidad', disponibilidadRoutes);
app.use('/api/login', loginRouter);
app.use('/api/usuarios', usuariosRouter);
app.use('/api/reservas', reservasRouter);
app.use('/api/imagenes', imagenesRouter);
app.use('/api/contact', contactRouter);
app.use('/api/ical', icalRouter);
app.use('/api/configuracion', configuracionRouter);
app.use('/api/resenas', resenasRouter);

// Health check for the deploy script and the uptime monitor. It renders nothing and calls
// nothing external: it only proves that this process answers and reaches the database.
// `release` is the name of the release folder (deploy/deploy.sh names them
// <timestamp>-<commit>), so a deploy can confirm that the new build is the one answering.
// Node resolves the `current` symlink when it loads the server, so this is the real folder.
const release = path.basename(rootFolder);
app.get('/api/health', async (_req, res) => {
	res.set('Cache-Control', 'no-store');
	let temporizador: NodeJS.Timeout | undefined;
	try {
		await Promise.race([
			pool.query('SELECT 1'),
			new Promise((_, rechazar) => {
				temporizador = setTimeout(() => rechazar(new Error('timeout')), 3000);
			}),
		]);
		res.json({ status: 'ok', release });
	} catch {
		res.status(503).json({ status: 'error', release });
	} finally {
		clearTimeout(temporizador);
	}
});



// Language files have NO hash in their name, unlike the bundles, so
// with the one-year cache of the other static files a returning visitor kept
// the old version and saw no new translation. Worse: since defaultLanguage
// is 'es', missing keys silently fell back to Spanish instead of failing visibly.
// With no-cache the browser revalidates and the ETag makes it almost always an empty 304.
app.use('/assets/i18n', express.static(path.join(browserDistFolder, 'assets/i18n'), {
	setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache'),
	index: false,
	redirect: false,
}));

// Browser static files
app.use(express.static(browserDistFolder, {
	maxAge: '1y',
	index: false,
	redirect: false,
}));

// Request logger
app.use((req, res, next) => {
	console.log('[SSR] Request:', req.url);
	next();
});

// SSR handler
app.use('/**', (req, res, next) => {
	angularApp
		.handle(req)
		.then(response =>
			response ? writeResponseToNodeResponse(response, res) : next()
		)
		.catch(next);
});


// Server start
if (isMainModule(import.meta.url)) {
	const port = process.env['PORT'] || 4000;
	app.listen(port, () => {
		console.log(`[SSR] Server listening on port ${port}`);
	});

	// Background iCal sync, independent of visits
	const INTERVALO_ICAL_MS = 15 * 60 * 1000; // 15 minutos
	sincronizarIcal(); // initial run at startup
	setInterval(sincronizarIcal, INTERVALO_ICAL_MS);

	// Stripe reconciliation: recovers payments whose webhook never arrived (server down, etc.)
	const INTERVALO_RECONCILIACION_MS = 15 * 60 * 1000; // 15 minutos
	reconciliarReservasPendientes();
	setInterval(reconciliarReservasPendientes, INTERVALO_RECONCILIACION_MS);

	// Calendar: fills in any missing days up to 12 months ahead (self-healing)
	const INTERVALO_CALENDARIO_MS = 6 * 60 * 60 * 1000; // 6 horas
	asegurarCalendario();
	setInterval(asegurarCalendario, INTERVALO_CALENDARIO_MS);

	// Calendar upkeep: finishes bookings whose check-out has arrived and closes days that can
	// no longer be booked. Hourly, so the stored states catch up soon after midnight.
	const INTERVALO_MANTENIMIENTO_MS = 60 * 60 * 1000; // 1 hora
	mantenerCalendario();
	setInterval(mantenerCalendario, INTERVALO_MANTENIMIENTO_MS);
}

export const reqHandler = createNodeRequestHandler(app);
