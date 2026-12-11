// Custom offers: a closed price for some dates, sent to one guest by email.
//
// The owners create an offer in /admin -> Ofertas for a stay the booking form does not cover
// (longer than max_noches, or a price agreed by email). The guest opens /offer/<token>, fills in
// their details and pays by card through Stripe Checkout, like any booking: the payment webhook
// confirms the booking and marks the offer as paid.
//
// While an offer is pending its days are held: closed, with disponibilidad.id_oferta set, so the
// website and the channels (through the iCal export) stop selling them. Expiring or withdrawing
// the offer reopens only the days it still holds.
import express from 'express';
import crypto from 'node:crypto';
import { pool } from '../db.js';
import { verificarAdmin } from './middleware/verificarAdmin.js';
import { enviarCorreo } from './utils/mailer.js';
import { getStripe, BASE_URL } from './stripe.routes.js';
import {
    correoOferta, fechaLimiteCancelacion, generarCodigoReserva, ivaParaEstancia
} from './utils/correosReserva.js';
import { horasEstancia } from './utils/horasEstancia.js';
import { inicioReservable, hoyLocal } from './utils/fechas.js';
import { versionCondiciones } from './utils/versionCondiciones.js';
import { urlSitio } from './utils/urlSitio.js';
import { MAX_HUESPEDES } from '../app/shared/capacidad.js';

const router = express.Router();

const IDIOMAS = ['es', 'en', 'de', 'no'];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const round2 = (n: number) => Math.round(n * 100) / 100;

// Dates as 'YYYY-MM-DD' strings in every answer, whatever the driver returns
const COLUMNAS = `id_oferta, token, DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
    DATE_FORMAT(fecha_fin, '%Y-%m-%d') AS fecha_fin, precio_total, mascota_permitida, precio_mascota,
    tipo_tarifa, dias_cancelacion, comision_cancelacion_pct, condiciones, cliente_nombre, cliente_email,
    idioma, caduca, estado, id_reserva, enviada, creada`;

function noches(inicio: string, fin: string): number {
    return Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86400000);
}

function diasEntre(inicio: string, fin: string): string[] {
    const dias: string[] = [];
    for (let t = Date.parse(`${inicio}T00:00:00Z`); t < Date.parse(`${fin}T00:00:00Z`); t += 86400000) {
        dias.push(new Date(t).toISOString().slice(0, 10));
    }
    return dias;
}

export function urlOferta(o: { token: string; idioma: string }): string {
    return urlSitio(BASE_URL, `/offer/${o.token}`, o.idioma);
}

/** VAT of an offer: the configured rate up to 30 nights, exempt beyond, as for any booking. */
async function ivaOferta(inicio: string, fin: string): Promise<number> {
    const [[cfgIva]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'iva_porcentaje'`) as any[];
    return ivaParaEstancia(noches(inicio, fin), parseFloat(cfgIva?.valor ?? '10') || 0);
}

/** Reopens the days a finished offer still holds. Days sold or blocked meanwhile are left alone. */
async function liberarDias(idOferta: number, conexion: any = pool): Promise<void> {
    await conexion.query(
        `UPDATE disponibilidad SET estado = IF(estado = 'cerrada', 'disponible', estado), id_oferta = NULL
         WHERE id_oferta = ?`,
        [idOferta]
    );
}

/**
 * Background job: offers past their date expire and give their days back. Not while the guest is
 * paying (a Checkout opened in the last 35 minutes), so a payment never lands on reopened days.
 */
export async function caducarOfertas(): Promise<void> {
    try {
        const [filas] = await pool.query(
            `SELECT o.id_oferta FROM ofertas o
             WHERE o.estado = 'pendiente' AND o.caduca < NOW()
               AND NOT EXISTS (SELECT 1 FROM reservas r
                   WHERE r.id_oferta = o.id_oferta AND r.estado_reserva = 'Pendiente' AND r.estado_pago = 'pendiente'
                     AND r.fecha_creacion > (NOW() - INTERVAL 35 MINUTE))`
        ) as any[];
        for (const { id_oferta } of filas) {
            const [r] = await pool.query(
                `UPDATE ofertas SET estado = 'caducada' WHERE id_oferta = ? AND estado = 'pendiente'`, [id_oferta]
            ) as any[];
            if (r.affectedRows) {
                await liberarDias(id_oferta);
                console.log(`[offers] offer #${id_oferta} expired, its days are available again`);
            }
        }
    } catch (err) {
        console.error('[offers] error expiring offers:', err);
    }
}

// ---------------------------------------------------------------------------
// Administration
// ---------------------------------------------------------------------------

// GET /api/ofertas — every offer, newest first, with the booking that paid it
router.get('/', verificarAdmin, async (_req, res) => {
    try {
        const [filas] = await pool.query(
            `SELECT o.*, DATE_FORMAT(o.fecha_inicio, '%Y-%m-%d') AS fecha_inicio, DATE_FORMAT(o.fecha_fin, '%Y-%m-%d') AS fecha_fin,
                    r.codigo AS reserva_codigo, r.cliente_nombre AS reserva_nombre, r.cliente_apellidos AS reserva_apellidos
             FROM ofertas o LEFT JOIN reservas r ON r.id_reserva = o.id_reserva
             ORDER BY o.id_oferta DESC`
        ) as any[];
        return res.json(filas.map((o: any) => ({ ...o, url: urlOferta(o) })));
    } catch (err) {
        console.error('[GET /api/ofertas]', err);
        return res.status(500).json({ error: 'Error al cargar las ofertas' });
    }
});

// POST /api/ofertas — creates an offer and holds its days
router.post('/', verificarAdmin, async (req, res) => {
    const b = req.body || {};
    const inicio = String(b.fecha_inicio || '');
    const fin = String(b.fecha_fin || '');
    const precio = round2(Number(b.precio_total));
    const mascotaPermitida = !!b.mascota_permitida;
    const precioMascota = mascotaPermitida ? round2(Number(b.precio_mascota) || 0) : 0;
    const tipoTarifa = b.tipo_tarifa === 'cancelable' ? 'cancelable' : 'no_cancelable';
    const idioma = IDIOMAS.includes(b.idioma) ? b.idioma : 'es';
    const email = String(b.cliente_email || '').trim();
    const nombre = String(b.cliente_nombre || '').trim().slice(0, 100) || null;
    const condiciones = String(b.condiciones || '').trim().slice(0, 5000) || null;
    const diasValidez = Math.floor(Number(b.dias_validez) || 0);

    if (!FECHA.test(inicio) || !FECHA.test(fin) || fin <= inicio) {
        return res.status(400).json({ error: 'Las fechas no son válidas' });
    }
    if (!inicioReservable(inicio)) {
        return res.status(400).json({ error: 'La entrada tiene que ser a partir de mañana' });
    }
    if (!(precio >= 1) || precio > 100000) return res.status(400).json({ error: 'El precio total no es válido' });
    if (precioMascota < 0 || precioMascota > 10000) return res.status(400).json({ error: 'El precio de la mascota no es válido' });
    if (email && !EMAIL.test(email)) return res.status(400).json({ error: 'El email del cliente no es válido' });
    if (diasValidez < 1 || diasValidez > 30) return res.status(400).json({ error: 'La validez tiene que ser de 1 a 30 días' });

    try {
        // A cancellable offer copies the cancellation terms in force, as a booking does
        let diasCancelacion: number | null = null;
        let comisionPct: number | null = null;
        if (tipoTarifa === 'cancelable') {
            const [[cfgDias]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'dias_cancelacion'`) as any[];
            const [[cfgComision]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'comision_cancelacion'`) as any[];
            diasCancelacion = parseInt(cfgDias?.valor || '30', 10);
            comisionPct = parseFloat(cfgComision?.valor) || 0;
            const limite = fechaLimiteCancelacion(inicio, diasCancelacion);
            const hoy = new Date(`${hoyLocal()}T00:00:00`);
            if (limite < hoy) {
                return res.status(400).json({ error: `La entrada está a menos de ${diasCancelacion} días: solo puede ser no cancelable` });
            }
        }

        const dias = diasEntre(inicio, fin);
        const token = crypto.randomBytes(32).toString('hex');
        const conexion = await pool.getConnection();
        try {
            await conexion.beginTransaction();
            const [filas] = await conexion.query(
                `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, estado FROM disponibilidad
                 WHERE fecha >= ? AND fecha < ? FOR UPDATE`,
                [inicio, fin]
            ) as any[];
            const libres = new Set(filas.filter((f: any) => f.estado === 'disponible').map((f: any) => f.fecha));
            const ocupados = dias.filter(d => !libres.has(d));
            if (ocupados.length) {
                await conexion.rollback();
                const lista = ocupados.slice(0, 6).map(d => d.split('-').reverse().join('/')).join(', ');
                return res.status(409).json({
                    error: `Estos días no están libres: ${lista}${ocupados.length > 6 ? ` y ${ocupados.length - 6} más` : ''}`
                });
            }
            const [r] = await conexion.query(
                `INSERT INTO ofertas (token, fecha_inicio, fecha_fin, precio_total, mascota_permitida, precio_mascota,
                    tipo_tarifa, dias_cancelacion, comision_cancelacion_pct, condiciones, cliente_nombre, cliente_email,
                    idioma, caduca)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW() + INTERVAL ? DAY)`,
                [token, inicio, fin, precio, mascotaPermitida ? 1 : 0, precioMascota, tipoTarifa, diasCancelacion,
                 comisionPct, condiciones, nombre, email || null, idioma, diasValidez]
            ) as any[];
            await conexion.query(
                `UPDATE disponibilidad SET estado = 'cerrada', fuente = 'local', id_oferta = ?
                 WHERE fecha >= ? AND fecha < ? AND estado = 'disponible'`,
                [r.insertId, inicio, fin]
            );
            await conexion.commit();
            return res.status(201).json({ id_oferta: r.insertId, url: urlOferta({ token, idioma }) });
        } catch (err) {
            await conexion.rollback().catch(() => undefined);
            throw err;
        } finally {
            conexion.release();
        }
    } catch (err) {
        console.error('[POST /api/ofertas]', err);
        return res.status(500).json({ error: 'Error al crear la oferta' });
    }
});

// POST /api/ofertas/:id/enviar — emails the offer to the guest (again, if it was already sent)
router.post('/:id/enviar', verificarAdmin, async (req, res) => {
    try {
        const [[o]] = await pool.query(`SELECT * FROM ofertas WHERE id_oferta = ?`, [req.params['id']]) as any[];
        if (!o) return res.status(404).json({ error: 'Oferta no encontrada' });
        if (o.estado !== 'pendiente') return res.status(409).json({ error: 'Solo se pueden enviar ofertas pendientes' });
        if (!o.cliente_email) return res.status(400).json({ error: 'La oferta no tiene email de cliente' });
        const c = correoOferta(o, urlOferta(o), await horasEstancia());
        try {
            await enviarCorreo(o.cliente_email, c.asunto, c.html, { replyTo: 'info@mhtorremolinos.com' });
        } catch (err) {
            console.error('[POST /api/ofertas/:id/enviar] mail failed:', err);
            return res.status(502).json({ error: 'No se pudo enviar el correo. Copia el enlace y envíalo tú.' });
        }
        await pool.query(`UPDATE ofertas SET enviada = NOW() WHERE id_oferta = ?`, [o.id_oferta]);
        return res.json({ mensaje: 'Oferta enviada' });
    } catch (err) {
        console.error('[POST /api/ofertas/:id/enviar]', err);
        return res.status(500).json({ error: 'Error al enviar la oferta' });
    }
});

// POST /api/ofertas/:id/anular — withdraws a pending offer and reopens its days
router.post('/:id/anular', verificarAdmin, async (req, res) => {
    try {
        const id = Number(req.params['id']);
        const [r] = await pool.query(
            `UPDATE ofertas SET estado = 'anulada' WHERE id_oferta = ? AND estado = 'pendiente'`, [id]
        ) as any[];
        if (!r.affectedRows) return res.status(409).json({ error: 'Solo se pueden anular ofertas pendientes' });
        await liberarDias(id);

        // A guest who is on the payment page right now must not be able to finish paying
        const stripe = getStripe();
        const [abiertas] = await pool.query(
            `SELECT stripe_checkout_session_id FROM reservas
             WHERE id_oferta = ? AND estado_reserva = 'Pendiente' AND estado_pago = 'pendiente'
               AND stripe_checkout_session_id IS NOT NULL`,
            [id]
        ) as any[];
        for (const { stripe_checkout_session_id } of abiertas) {
            await stripe?.checkout.sessions.expire(stripe_checkout_session_id).catch(() => undefined);
        }
        return res.json({ mensaje: 'Oferta anulada' });
    } catch (err) {
        console.error('[POST /api/ofertas/:id/anular]', err);
        return res.status(500).json({ error: 'Error al anular la oferta' });
    }
});

// ---------------------------------------------------------------------------
// The guest's page
// ---------------------------------------------------------------------------

// The token is long and random; this only stops someone trying them in bulk
const intentosPorIp = new Map<string, { n: number; hasta: number }>();
function limiteSuperado(ip: string): boolean {
    const ahora = Date.now();
    const registro = intentosPorIp.get(ip);
    if (!registro || ahora > registro.hasta) {
        intentosPorIp.set(ip, { n: 1, hasta: ahora + 10 * 60 * 1000 });
        return false;
    }
    return ++registro.n > 30;
}

async function ofertaPorToken(token: string): Promise<any | null> {
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const [[o]] = await pool.query(`SELECT ${COLUMNAS} FROM ofertas WHERE token = ?`, [token]) as any[];
    return o || null;
}

// GET /api/ofertas/publica/:token — what the guest sees
router.get('/publica/:token', async (req, res) => {
    if (limiteSuperado(req.ip || 'desconocida')) return res.status(429).json({ error: 'Demasiados intentos' });
    try {
        const o = await ofertaPorToken(String(req.params['token']));
        if (!o) return res.status(404).json({ error: 'Oferta no encontrada' });
        // An expired offer that the job has not reached yet is shown as expired already
        const estado = o.estado === 'pendiente' && new Date(o.caduca) < new Date() ? 'caducada' : o.estado;
        let tokenReserva: string | null = null;
        if (o.estado === 'pagada' && o.id_reserva) {
            const [[r]] = await pool.query(`SELECT token_acceso FROM reservas WHERE id_reserva = ?`, [o.id_reserva]) as any[];
            tokenReserva = r?.token_acceso || null;
        }
        return res.json({
            fecha_inicio: o.fecha_inicio,
            fecha_fin: o.fecha_fin,
            noches: noches(o.fecha_inicio, o.fecha_fin),
            precio_total: Number(o.precio_total),
            mascota_permitida: !!o.mascota_permitida,
            precio_mascota: Number(o.precio_mascota),
            tipo_tarifa: o.tipo_tarifa,
            fecha_limite_cancelacion: o.tipo_tarifa === 'cancelable'
                ? fechaLimiteCancelacion(o.fecha_inicio, o.dias_cancelacion).toISOString().slice(0, 10) : null,
            comision_cancelacion_pct: Number(o.comision_cancelacion_pct) || 0,
            iva_pct: await ivaOferta(o.fecha_inicio, o.fecha_fin),
            condiciones: o.condiciones,
            cliente_nombre: o.cliente_nombre,
            cliente_email: o.cliente_email,
            idioma: o.idioma,
            caduca: o.caduca,
            estado,
            token_reserva: tokenReserva
        });
    } catch (err) {
        console.error('[GET /api/ofertas/publica/:token]', err);
        return res.status(500).json({ error: 'Error al cargar la oferta' });
    }
});

// POST /api/ofertas/publica/:token/reservar — the guest's details; answers with the Stripe page
router.post('/publica/:token/reservar', async (req, res) => {
    if (limiteSuperado(req.ip || 'desconocida')) return res.status(429).json({ error: 'Demasiados intentos' });
    const b = req.body || {};
    if (b.aceptaCondiciones !== true) return res.status(400).json({ error: 'Debes aceptar las condiciones' });
    const nombre = String(b.nombre || '').trim().slice(0, 100);
    const apellidos = String(b.apellidos || '').trim().slice(0, 150);
    const email = String(b.email || '').trim().slice(0, 150);
    const prefijo = String(b.prefijo || '').trim().slice(0, 8);
    const telefono = String(b.telefono || '').trim().slice(0, 30);
    const nota = String(b.nota || '').trim().slice(0, 2000) || null;
    const huespedes = Number(b.huespedes);
    if (!nombre || !apellidos || !EMAIL.test(email) || !telefono) {
        return res.status(400).json({ error: 'Faltan datos del huésped' });
    }
    if (!Number.isInteger(huespedes) || huespedes < 1 || huespedes > MAX_HUESPEDES) {
        return res.status(400).json({ error: 'Número de huéspedes no válido' });
    }

    try {
        const o = await ofertaPorToken(String(req.params['token']));
        if (!o) return res.status(404).json({ error: 'Oferta no encontrada' });
        if (o.estado !== 'pendiente' || new Date(o.caduca) < new Date()) {
            return res.status(409).json({ error: 'Esta oferta ya no está disponible', estado: o.estado });
        }
        const conMascota = !!b.conMascota && !!o.mascota_permitida;
        const n = noches(o.fecha_inicio, o.fecha_fin);

        // Its days must still be held by it (or free): a channel may have blocked one meanwhile
        const [[libres]] = await pool.query(
            `SELECT COUNT(*) AS n FROM disponibilidad
             WHERE fecha >= ? AND fecha < ? AND (estado = 'disponible' OR (estado = 'cerrada' AND id_oferta = ?))`,
            [o.fecha_inicio, o.fecha_fin, o.id_oferta]
        ) as any[];
        if (Number(libres.n) !== n) {
            return res.status(409).json({ error: 'Las fechas de esta oferta ya no están disponibles. Escríbenos.' });
        }

        const importeMascota = conMascota ? Number(o.precio_mascota) : 0;
        const precioTotal = round2(Number(o.precio_total) + importeMascota);
        const ivaPct = await ivaOferta(o.fecha_inicio, o.fecha_fin);
        const [[cfgDias]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'dias_cancelacion'`) as any[];
        const [[cfgComision]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'comision_cancelacion'`) as any[];
        const diasCancelacion = o.dias_cancelacion ?? parseInt(cfgDias?.valor || '30', 10);
        const comisionPct = o.comision_cancelacion_pct ?? (parseFloat(cfgComision?.valor) || 0);
        const tokenAcceso = crypto.randomBytes(32).toString('hex');
        const idCondicionesVersion = await versionCondiciones(pool, o.idioma).catch(err => {
            console.error('[POST /api/ofertas/publica/:token/reservar] Could not store the terms version:', err);
            return null;
        });

        let idReserva = 0;
        for (let intento = 0; ; intento++) {
            try {
                const [r] = await pool.query(
                    `INSERT INTO reservas
                       (codigo, id_usuario, cliente_nombre, cliente_apellidos, cliente_email, cliente_prefijo, cliente_telefono,
                        cliente_idioma, fecha_inicio, fecha_fin, n_personas, bebe, mascota, nota_adicional, precio_total, iva_pct,
                        id_oferta, tipo_tarifa, descuento_aplicado, comision_cancelacion_pct, dias_cancelacion,
                        precio_mascota_noche, importe_mascota, estado_pago, token_acceso, condiciones_aceptadas, id_condiciones_version)
                     VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, 'pendiente', ?, NOW(), ?)`,
                    [generarCodigoReserva(), nombre, apellidos, email, prefijo, telefono, o.idioma,
                     o.fecha_inicio, o.fecha_fin, huespedes, b.conBebe ? 1 : 0, conMascota ? 1 : 0, nota,
                     precioTotal, ivaPct, o.id_oferta, o.tipo_tarifa, comisionPct, diasCancelacion,
                     conMascota ? importeMascota : null, tokenAcceso, idCondicionesVersion]
                ) as any[];
                idReserva = r.insertId;
                break;
            } catch (err: any) {
                if (err?.code !== 'ER_DUP_ENTRY' || !String(err?.sqlMessage || '').includes('codigo') || intento >= 4) throw err;
            }
        }

        const stripe = getStripe();
        if (!stripe) {
            console.error('[POST /api/ofertas/publica/:token/reservar] STRIPE_SECRET_KEY not set');
            return res.status(503).json({ error: 'El pago no está disponible en este momento. Inténtalo más tarde o escríbenos.' });
        }
        const f = (d: string) => d.split('-').reverse().join('-');
        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            // Card only, authorised at once, as for any booking (see POST /api/reservas)
            payment_method_types: ['card'],
            customer_email: email,
            line_items: [{
                quantity: 1,
                price_data: {
                    currency: 'eur',
                    unit_amount: Math.round(precioTotal * 100),
                    product_data: {
                        name: `M&H Torremolinos · ${f(o.fecha_inicio)} → ${f(o.fecha_fin)}`,
                        description: `Oferta personalizada · ${n} noches · ${huespedes} huéspedes${conMascota ? ' · mascota' : ''}${ivaPct > 0 ? ` · IVA ${ivaPct} % incluido` : ''}`
                    }
                }
            }],
            invoice_creation: { enabled: true },
            metadata: { id_reserva: String(idReserva), id_oferta: String(o.id_oferta) },
            expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
            success_url: urlSitio(BASE_URL, `/offer/${o.token}?pago=ok`, o.idioma),
            cancel_url: urlSitio(BASE_URL, `/offer/${o.token}?pago=cancelado`, o.idioma)
        });
        await pool.query(`UPDATE reservas SET stripe_checkout_session_id = ? WHERE id_reserva = ?`, [session.id, idReserva]);
        return res.json({ url: session.url });
    } catch (err) {
        console.error('[POST /api/ofertas/publica/:token/reservar]', err);
        return res.status(500).json({ error: 'Error interno al procesar la reserva' });
    }
});

export default router;
