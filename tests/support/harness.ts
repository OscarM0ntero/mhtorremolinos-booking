import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, expect, vi } from 'vitest';
import { pool } from '../../src/db.js';
import codigosRouter from '../../src/api/codigos.routes.js';
import disponibilidadRouter from '../../src/api/disponibilidad.routes.js';
import icalRouter from '../../src/api/ical.routes.js';
import ofertasRouter from '../../src/api/ofertas.routes.js';
import reservasRouter from '../../src/api/reservas.routes.js';
import stripeRouter, { getStripe } from '../../src/api/stripe.routes.js';
import { hoyLocal, sumarDias } from '../../src/api/utils/fechas.js';
import * as mailer from '../../src/api/utils/mailer.js';

export { pool };

/** The emails "sent" since the test started. */
export const buzon = (mailer as any).buzon as { para: string; asunto: string; html: string }[];
export const correosA = (para: string) => buzon.filter(c => c.para === para);

/** A date some days from today, so the tests do not depend on when they run. */
export const enDias = (n: number) => sumarDias(hoyLocal(), n);

export const filas = async (sql: string, valores: any[] = []) => (await pool.query(sql, valores) as any[])[0] as any[];
export const fila = async (sql: string, valores: any[] = []) => (await filas(sql, valores))[0];

// ---- Stripe --------------------------------------------------------------------------------
// The real library with a fake key; only the calls that go out to Stripe are replaced. The
// signature of the webhook is made and checked by the library itself.
const cliente = getStripe()!;
let sesiones = 0;
export const stripe = {
	crearSesion: vi.spyOn(cliente.checkout.sessions, 'create'),
	leerSesion: vi.spyOn(cliente.checkout.sessions, 'retrieve'),
	caducarSesion: vi.spyOn(cliente.checkout.sessions, 'expire'),
	leerPago: vi.spyOn(cliente.paymentIntents, 'retrieve'),
	devolver: vi.spyOn(cliente.refunds, 'create'),
};

/** The session of the last booking, as Stripe would report it once paid. */
export function sesionStripe(cambios: Record<string, any> = {}) {
	const datos = stripe.crearSesion.mock.calls.at(-1)![0] as any;
	return {
		id: `cs_test_${sesiones}`, object: 'checkout.session', status: 'complete', payment_status: 'paid',
		amount_total: datos.line_items[0].price_data.unit_amount, payment_intent: `pi_test_${sesiones}`,
		metadata: datos.metadata, customer_details: { address: { country: 'NO' } }, ...cambios,
	};
}

/** Sends a webhook event signed like Stripe's. */
export async function webhook(type: string, object: any, secreto = process.env['STRIPE_WEBHOOK_SECRET']!) {
	const payload = JSON.stringify({ id: 'evt_test', object: 'event', type, data: { object } });
	return pedir('POST', '/api/stripe/webhook', payload, {
		'stripe-signature': cliente.webhooks.generateTestHeaderString({ payload, secret: secreto }),
	});
}
export const pagar = (cambios = {}) => webhook('checkout.session.completed', sesionStripe(cambios));

// ---- Server --------------------------------------------------------------------------------
// The same routers as src/server.ts, in the same order, without the Angular pages
const app = express();
app.set('trust proxy', 'loopback');
app.use('/api/stripe', stripeRouter);
app.use(express.json());
app.use('/api/disponibilidad', disponibilidadRouter);
app.use('/api/reservas', reservasRouter);
app.use('/api/ical', icalRouter);
app.use('/api/codigos', codigosRouter);
app.use('/api/ofertas', ofertasRouter);
const servidor = app.listen(0, '127.0.0.1');

let peticiones = 0;
export async function pedir(metodo: string, ruta: string, cuerpo?: any, cabeceras: Record<string, string> = {}) {
	peticiones++;
	const r = await fetch(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}${ruta}`, {
		method: metodo,
		body: cuerpo === undefined || typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
		headers: {
			'content-type': 'application/json',
			// Every request from another address, so the limits per visitor do not mix the tests
			'x-forwarded-for': `10.0.${peticiones >> 8}.${peticiones & 255}`,
			...cabeceras,
		},
	});
	const texto = await r.text();
	const json = r.headers.get('content-type')?.includes('application/json') ? JSON.parse(texto) : null;
	return { estado: r.status, json, texto };
}

const token = (rol: string) => ({ authorization: `Bearer ${jwt.sign({ id: 1, rol }, process.env['SECRET']!)}` });
export const pedirAdmin = (metodo: string, ruta: string, cuerpo?: any) => pedir(metodo, ruta, cuerpo, token('administrador'));
export const pedirCliente = (metodo: string, ruta: string, cuerpo?: any) => pedir(metodo, ruta, cuerpo, token('cliente'));

// ---- Data ----------------------------------------------------------------------------------

const CONFIGURACION: Record<string, string> = {
	min_noches: '4', max_noches: '60', max_noches_cancelable: '30', dias_cancelacion: '30', descuento_no_cancelable: '10',
	comision_cancelacion: '2', precio_mascota: '10', iva_porcentaje: '10', hora_checkin: '16:00', hora_checkout: '11:00',
};
export async function configurar(valores: Record<string, string>) {
	for (const [clave, valor] of Object.entries(valores)) {
		await pool.query(`INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)`, [clave, valor]);
	}
}

/** Changes some days of the calendar: from `desde` up to, not including, `hasta`. */
export async function dias(desde: string, hasta: string, cambios: Record<string, any>) {
	await pool.query(`UPDATE disponibilidad SET ? WHERE fecha >= ? AND fecha < ?`, [cambios, desde, hasta]);
}
/** The states of the nights of a stay, without repeating: ['reservada'] if all of them are sold. */
export async function estados(desde: string, hasta: string): Promise<string[]> {
	return (await filas(`SELECT DISTINCT estado FROM disponibilidad WHERE fecha >= ? AND fecha < ?`, [desde, hasta])).map(d => d.estado);
}

export const solicitud = (cambios: Record<string, any> = {}) => ({
	recaptcha: 'human', aceptaCondiciones: true, nombre: 'Kari', apellidos: 'Nordmann', email: 'kari@example.test',
	prefijo: '+47', telefono: '40000000', huespedes: 4, conBebe: false, conMascota: false, nota: '', idioma: 'no',
	fechaInicio: enDias(90), fechaFin: enDias(97), tipo_tarifa: 'cancelable', ...cambios,
});

/** Books through the API and returns the stored row. */
export async function reservar(cambios: Record<string, any> = {}) {
	const r = await pedir('POST', '/api/reservas', solicitud(cambios));
	expect(r, r.texto).toMatchObject({ estado: 200 });
	return fila(`SELECT * FROM reservas WHERE token_acceso = ?`, [r.json.token]);
}
/** Books and pays. */
export async function reservarYPagar(cambios: Record<string, any> = {}) {
	const { id_reserva } = await reservar(cambios);
	expect((await pagar()).estado).toBe(200);
	return leerReserva(id_reserva);
}
export const leerReserva = (id: number) => fila(`SELECT * FROM reservas WHERE id_reserva = ?`, [id]);

beforeAll(async () => {
	if (!servidor.listening) await once(servidor, 'listening');
});

beforeEach(async () => {
	for (const tabla of ['reservas', 'ofertas', 'codigos_descuento', 'disponibilidad']) await pool.query(`DELETE FROM ${tabla}`);
	await configurar(CONFIGURACION);
	// 150 nights free from today, at 100 € each
	await pool.query(`INSERT INTO disponibilidad (fecha, precio, estado, fuente) VALUES ?`,
		[Array.from({ length: 150 }, (_, i) => [enDias(i), 100, 'disponible', 'local'])]);

	buzon.length = 0;
	for (const llamada of Object.values(stripe)) llamada.mockReset();
	stripe.crearSesion.mockImplementation((async () => {
		sesiones++;
		return { id: `cs_test_${sesiones}`, url: `https://checkout.stripe.test/${sesiones}` };
	}) as any);
	stripe.leerPago.mockResolvedValue({ latest_charge: { balance_transaction: { fee: 1234 } } } as any);
	stripe.devolver.mockResolvedValue({ id: 're_test' } as any);
	stripe.caducarSesion.mockResolvedValue({} as any);
});

afterAll(async () => {
	servidor.close();
	await pool.end();
});
