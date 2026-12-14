// Bookings backend
import express from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { pool, secret } from '../db.js';
import { enviarCorreoSinFallar } from './utils/mailer.js';
import dotenv from 'dotenv';
import { verificarRecaptcha } from './utils/verificarRecaptcha.js';
import { getStripe, BASE_URL } from './stripe.routes.js';
import { verificarAdmin } from './middleware/verificarAdmin.js';
import { importeEmail, fechaCorta } from './utils/emailTemplate.js';
import {
    ADMIN_EMAILS, calcularComision, fechaLimiteCancelacion, generarCodigoReserva, codigoVisible, desglosePrecio,
    correoConfirmacion, correoCancelacion, correoAdmin, filasAdmin, calendarioReserva, ivaParaEstancia
} from './utils/correosReserva.js';
import { COLUMNAS_CODIGO, comprobarCodigo, importeDescuentoCodigo, normalizarCodigo, MotivoCodigo } from './utils/codigosDescuento.js';
import { usosCodigo } from './codigos.routes.js';

// What the guest reads when a discount code stopped being valid between "apply" and "pay"
const MENSAJES_CODIGO: Record<MotivoCodigo, string> = {
    NO_EXISTE: 'El código de descuento no existe o ya no está activo',
    CADUCADO: 'El código de descuento ya no se puede usar',
    FECHAS: 'El código de descuento no es válido para estas fechas',
    MIN_NOCHES: 'El código de descuento necesita una estancia más larga',
    AGOTADO: 'El código de descuento ya se ha usado el máximo de veces',
    CANCELABLE: 'El código de descuento solo es válido con la tarifa no cancelable',
    IMPORTE: 'El código de descuento no se puede aplicar a este importe',
};
import { horasEstancia } from './utils/horasEstancia.js';
import { inicioReservable } from './utils/fechas.js';
import { versionCondiciones } from './utils/versionCondiciones.js';
import { urlSitio } from './utils/urlSitio.js';
import { MAX_HUESPEDES } from '../app/shared/capacidad.js';

const ESTADOS_RESERVA = ['Pendiente', 'Confirmada', 'Rechazada', 'Cancelada', 'Finalizada'];

// Allowed state changes. It used to be possible to jump from any state to any other, which
// allowed impossible combinations (e.g. reconfirming an already refunded booking, leaving a
// "Confirmada" stay that nobody has paid for). Final states accept no further changes.
// Pendiente is no longer cancelled by hand: these are unfinished payments cleaned up by the reconciliation job.
// Doing it from the panel opened a gap — if the guest paid right afterwards, the money
// landed on an already cancelled booking.
const TRANSICIONES: Record<string, string[]> = {
    'Pendiente': ['Confirmada'],
    'Confirmada': ['Finalizada', 'Cancelada'],
    'Rechazada': [],
    'Cancelada': [],
    'Finalizada': []
};

function formatearFecha(fecha: string | Date): string {
    const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
    const dia = d.getDate().toString().padStart(2, '0');
    const mes = (d.getMonth() + 1).toString().padStart(2, '0');
    const año = d.getFullYear();
    return `${dia}-${mes}-${año}`;
}

function formatearFechaSQL(fecha: string | Date): string {
    const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
    const dia = d.getDate().toString().padStart(2, '0');
    const mes = (d.getMonth() + 1).toString().padStart(2, '0');
    const año = d.getFullYear();
    return `${año}-${mes}-${dia}`;
}


dotenv.config();

const router = express.Router();

// The contact details of the booking go first: they are the ones the panel edits. The account of old
// bookings (migration 004) used to win, so an edited name or email was saved but never shown
router.get('/', verificarAdmin, async (req, res) => {
    const estado = req.query['estado'] as string;
    if (estado) {
        if (!ESTADOS_RESERVA.includes(estado)) {
            return res.status(400).json({ error: 'Estado no válido' });
        }

        try {
            const [rows] = await pool.query(
                `SELECT r.*,
                    COALESCE(r.cliente_nombre,    u.nombre)    AS nombre,
                    COALESCE(r.cliente_apellidos, u.apellidos) AS apellidos,
                    COALESCE(r.cliente_email,     u.email)     AS email,
                    COALESCE(r.cliente_prefijo,   u.prefijo)   AS prefijo,
                    COALESCE(r.cliente_telefono,  u.telefono)  AS telefono
                 FROM reservas r
                 LEFT JOIN usuarios u ON r.id_usuario = u.id_usuario
                 WHERE r.estado_reserva = ?
                 ORDER BY r.fecha_inicio ASC`,
                [estado]
            );
            return res.json(rows);
        } catch (err) {
            console.error(`[GET /api/reservas/?estado=${estado}]`, err);
            return res.status(500).json({ error: 'Error al obtener reservas por estado' });
        }
    } else {
        try {
            const [rows] = await pool.query(
                `SELECT r.*,
                    COALESCE(r.cliente_nombre,    u.nombre)    AS nombre,
                    COALESCE(r.cliente_apellidos, u.apellidos) AS apellidos,
                    COALESCE(r.cliente_email,     u.email)     AS email,
                    COALESCE(r.cliente_prefijo,   u.prefijo)   AS prefijo,
                    COALESCE(r.cliente_telefono,  u.telefono)  AS telefono
                 FROM reservas r
                 LEFT JOIN usuarios u ON r.id_usuario = u.id_usuario
                 ORDER BY r.fecha_inicio ASC`
            );
            return res.json(rows);
        } catch (err) {
            console.error('[GET /api/reservas]', err);
            return res.status(500).json({ error: 'Error al obtener las reservas' });
        }
    }
});


// ---------------------------------------------------------------------------
// Guest access to their booking through a magic link (no account or password)
// ---------------------------------------------------------------------------

// Simple per-IP limit so the token cannot be brute-forced
const intentosPorIp = new Map<string, { n: number; hasta: number }>();
const LIMITE_INTENTOS = 20;
const VENTANA_MS = 10 * 60 * 1000;

function limiteSuperado(ip: string): boolean {
    const ahora = Date.now();
    const registro = intentosPorIp.get(ip);
    if (!registro || ahora > registro.hasta) {
        intentosPorIp.set(ip, { n: 1, hasta: ahora + VENTANA_MS });
        return false;
    }
    registro.n++;
    return registro.n > LIMITE_INTENTOS;
}


function hoySinHora(): Date {
    const ahora = new Date();
    return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
}

// Only the fields the guest needs to see: no internal ids or Stripe data
function reservaPublica(r: any) {
    const limiteCancelacion = fechaLimiteCancelacion(r.fecha_inicio, r.dias_cancelacion);
    const cancelable = r.tipo_tarifa === 'cancelable'
        && r.estado_reserva === 'Confirmada'
        && r.estado_pago === 'pagado'
        && hoySinHora() <= limiteCancelacion;

    const base = Number(r.importe_pagado ?? r.precio_total);
    const comision = calcularComision(base, r.comision_cancelacion_pct);

    return {
        // Short code for the guest to quote (MH-7K3P9Q); the numeric id stays internal
        codigo: codigoVisible(r) || null,
        desglose: desglosePrecio(r),
        nombre: r.cliente_nombre,
        apellidos: r.cliente_apellidos,
        email: r.cliente_email,
        prefijo: r.cliente_prefijo,
        telefono: r.cliente_telefono,
        fecha_inicio: r.fecha_inicio,
        fecha_fin: r.fecha_fin,
        n_personas: r.n_personas,
        bebe: !!r.bebe,
        mascota: !!r.mascota,
        nota_adicional: r.nota_adicional,
        precio_total: r.precio_total,
        importe_pagado: r.importe_pagado,
        tipo_tarifa: r.tipo_tarifa,
        descuento_aplicado: r.descuento_aplicado,
        dias_cancelacion: r.dias_cancelacion,
        // Last day (inclusive) on which cancellation is accepted. Null for non-refundable bookings.
        fecha_limite_cancelacion: r.tipo_tarifa === 'cancelable' ? formatearFechaSQL(limiteCancelacion) : null,
        precio_mascota_noche: r.precio_mascota_noche,
        estado_reserva: r.estado_reserva,
        estado_pago: r.estado_pago,
        fecha_creacion: r.fecha_creacion,
        puede_cancelar: cancelable,
        // Breakdown of what would be refunded on cancellation
        comision_cancelacion_pct: Number(r.comision_cancelacion_pct) || 0,
        comision_cancelacion: comision,
        importe_reembolsable: Math.round((base - comision) * 100) / 100
    };
}

// GET /api/reservas/token/:token — view the booking from the email link
router.get('/token/:token', async (req, res) => {
    const ip = req.ip || 'desconocida';
    if (limiteSuperado(ip)) {
        return res.status(429).json({ error: 'Demasiados intentos, prueba de nuevo más tarde' });
    }

    const { token } = req.params;
    if (!token || token.length < 32) return res.status(404).json({ error: 'Reserva no encontrada' });

    try {
        const [rows] = await pool.query(`SELECT * FROM reservas WHERE token_acceso = ?`, [token]) as any[];
        if (rows.length === 0) return res.status(404).json({ error: 'Reserva no encontrada' });
        return res.json(reservaPublica(rows[0]));
    } catch (err) {
        console.error('[GET /api/reservas/token/:token]', err);
        return res.status(500).json({ error: 'Error al obtener la reserva' });
    }
});

// GET /api/reservas/token/:token/calendario.ics — the stay as a calendar file, for "add to calendar"
router.get('/token/:token/calendario.ics', async (req, res) => {
    const ip = req.ip || 'desconocida';
    if (limiteSuperado(ip)) {
        return res.status(429).json({ error: 'Demasiados intentos, prueba de nuevo más tarde' });
    }

    const { token } = req.params;
    if (!token || token.length < 32) return res.status(404).json({ error: 'Reserva no encontrada' });

    try {
        const [rows] = await pool.query(`SELECT * FROM reservas WHERE token_acceso = ?`, [token]) as any[];
        if (rows.length === 0 || rows[0].estado_reserva !== 'Confirmada') {
            return res.status(404).json({ error: 'Reserva no encontrada' });
        }
        res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="mh-torremolinos.ics"');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Robots-Tag', 'noindex');
        return res.send(calendarioReserva(rows[0], await horasEstancia()));
    } catch (err) {
        console.error('[GET /api/reservas/token/:token/calendario.ics]', err);
        return res.status(500).json({ error: 'Error al generar el calendario' });
    }
});

// POST /api/reservas/token/:token/cancelar — cancellation by the guest
router.post('/token/:token/cancelar', async (req, res) => {
    const ip = req.ip || 'desconocida';
    if (limiteSuperado(ip)) {
        return res.status(429).json({ error: 'Demasiados intentos, prueba de nuevo más tarde' });
    }

    const { token } = req.params;
    if (!token || token.length < 32) return res.status(404).json({ error: 'Reserva no encontrada' });

    try {
        const [rows] = await pool.query(`SELECT * FROM reservas WHERE token_acceso = ?`, [token]) as any[];
        if (rows.length === 0) return res.status(404).json({ error: 'Reserva no encontrada' });

        const reserva = rows[0];
        const publica = reservaPublica(reserva);
        if (!publica.puede_cancelar) {
            return res.status(400).json({ error: 'Esta reserva ya no se puede cancelar' });
        }

        // Refund in full before touching the state: if Stripe fails, nothing is cancelled
        const stripe = getStripe();
        if (!stripe || !reserva.stripe_payment_intent_id) {
            return res.status(503).json({ error: 'No se puede procesar el reembolso automáticamente. Contacta con nosotros.' });
        }
        // The amount is refunded minus the cancellation fees
        const importePagado = Number(reserva.importe_pagado ?? reserva.precio_total);
        const comision = calcularComision(importePagado, reserva.comision_cancelacion_pct);
        const aDevolver = Math.round((importePagado - comision) * 100) / 100;

        try {
            await stripe.refunds.create({
                payment_intent: reserva.stripe_payment_intent_id,
                amount: Math.round(aDevolver * 100)
            });
        } catch (err) {
            console.error('[POST /api/reservas/token/:token/cancelar] Stripe:', err);
            return res.status(500).json({ error: 'No se pudo procesar el reembolso. Contacta con nosotros.' });
        }

        await pool.query(
            `UPDATE reservas SET estado_reserva = 'Cancelada', estado_pago = 'reembolsado' WHERE id_reserva = ?`,
            [reserva.id_reserva]
        );

        // Release the calendar days
        const inicio = new Date(reserva.fecha_inicio);
        const fin = new Date(reserva.fecha_fin);
        const cursor = new Date(inicio);
        while (cursor < fin) {
            await pool.query(
                `UPDATE disponibilidad SET estado = 'disponible', fuente = 'local', id_reserva = NULL
                 WHERE fecha = ? AND id_reserva = ?`,
                [formatearFechaSQL(cursor), reserva.id_reserva]
            );
            cursor.setDate(cursor.getDate() + 1);
        }

        // The cancellation is done: from here on a failed email is logged, not reported as an
        // error, or the guest would be told it failed while the refund had already been made.
        const c = correoCancelacion(reserva, { pagado: importePagado, comision, devuelto: aDevolver });
        await enviarCorreoSinFallar(reserva.cliente_email, c.asunto, c.html);
        for (const admin of ADMIN_EMAILS) {
            await enviarCorreoSinFallar(admin, `Reserva cancelada por el cliente — ${codigoVisible(reserva)} #${reserva.id_reserva}`, correoAdmin(
                'Reserva cancelada por el cliente',
                'El huésped ha cancelado su reserva desde el enlace privado. Los días han vuelto a quedar disponibles.',
                filasAdmin(reserva, [
                    ['Pagado', importeEmail(importePagado, 'es')],
                    ['Gastos de cancelación', importeEmail(comision, 'es')],
                    ['Reembolsado', importeEmail(aDevolver, 'es')]
                ])
            ));
        }

        return res.json({ mensaje: 'Reserva cancelada y reembolsada' });
    } catch (err) {
        console.error('[POST /api/reservas/token/:token/cancelar]', err);
        return res.status(500).json({ error: 'Error al cancelar la reserva' });
    }
});

router.post('/', async (req, res) => {
    const token = req.body.recaptcha;
    const esValido = await verificarRecaptcha(token);
    if (!esValido) {
        return res.status(400).json({ error: 'Fallo al verificar reCAPTCHA' });
    }

    // The terms are accepted in step 2. They are also checked here: if only the browser
    // checked them, sending the request by hand would be enough to skip the checkbox.
    if (req.body.aceptaCondiciones !== true) {
        return res.status(400).json({ error: 'Debes aceptar las condiciones de reserva' });
    }

    const {
        nombre, apellidos, email, telefono, prefijo,
        huespedes, conBebe, conMascota, nota,
        fechaInicio, fechaFin, idioma,
        tipo_tarifa = 'cancelable'
    } = req.body;

    const IDIOMAS = ['es', 'en', 'de', 'no'];
    const clienteIdioma = IDIOMAS.includes(idioma) ? idioma : 'en';

    // The form only offers 1 to MAX_HUESPEDES, but a request sent by hand could ask for more
    const numeroHuespedes = Number(huespedes);
    if (!Number.isInteger(numeroHuespedes) || numeroHuespedes < 1 || numeroHuespedes > MAX_HUESPEDES) {
        return res.status(400).json({ error: 'Número de huéspedes no válido' });
    }

    // Before anything reads them: a request without dates used to end in an error nobody caught
    const FECHA = /^\d{4}-\d{2}-\d{2}$/;
    if (!FECHA.test(fechaInicio) || !FECHA.test(fechaFin)) {
        return res.status(400).json({ error: 'Las fechas no son válidas' });
    }

    const fechaInicioFmt = formatearFecha(fechaInicio);
    const fechaFinFmt = formatearFecha(fechaFin);
    const esNoCancelable = tipo_tarifa === 'no_cancelable';

    try {
        // 1. Minimum and maximum stay. Longer stays are arranged by email: beyond two months in a
        //    row they are not tourist stays any more but a seasonal let under the LAU.
        const [[cfgMin]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'min_noches'`) as any[];
        const [[cfgMax]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'max_noches'`) as any[];
        const minNoches = parseInt(cfgMin?.valor || '1', 10);
        const maxNoches = parseInt(cfgMax?.valor || '60', 10) || 60;
        const noches = Math.round((new Date(fechaFin).getTime() - new Date(fechaInicio).getTime()) / 86400000);
        if (!Number.isFinite(noches) || noches < minNoches) {
            return res.status(400).json({ error: `La estancia mínima es de ${minNoches} noches` });
        }
        if (noches > maxNoches) {
            return res.status(400).json({ error: `Para estancias de más de ${maxNoches} noches, escríbenos a info@mhtorremolinos.com` });
        }

        // 2. Availability and rate: checked on the server, the client is never trusted
        const inicioSQL = formatearFechaSQL(fechaInicio);
        const finSQL = formatearFechaSQL(fechaFin);

        // Past days, and today, cannot be booked. This used to rely only on a database event
        // closing them, so if it did not run, the stored state alone let them through.
        if (!inicioReservable(inicioSQL)) {
            return res.status(409).json({ error: 'Las fechas seleccionadas ya no están disponibles' });
        }
        const [diasRows] = await pool.query(
            `SELECT fecha, precio, estado, cancelable FROM disponibilidad WHERE fecha >= ? AND fecha < ? ORDER BY fecha`,
            [inicioSQL, finSQL]
        ) as any[];

        if (diasRows.length !== noches || diasRows.some((d: any) => d.estado !== 'disponible')) {
            return res.status(409).json({ error: 'Las fechas seleccionadas ya no están disponibles' });
        }

        const todosCancelables = diasRows.every((d: any) => d.cancelable !== 0);
        if (!esNoCancelable && !todosCancelables) {
            return res.status(400).json({ error: 'Estas fechas solo admiten la tarifa no cancelable' });
        }
        // Long stays only with the non-refundable rate (they still get its discount, like a
        // booking made after the cancellation deadline)
        const [[cfgMaxCancelable]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'max_noches_cancelable'`) as any[];
        const maxNochesCancelable = parseInt(cfgMaxCancelable?.valor || '30', 10) || 30;
        if (!esNoCancelable && noches > maxNochesCancelable) {
            return res.status(400).json({ error: `Las estancias de más de ${maxNochesCancelable} noches solo admiten la tarifa no cancelable` });
        }

        // No customer accounts: the booking keeps its own snapshot of the guest data
        // and is managed through the magic link sent by email.

        // 3. Snapshot of the configuration at booking time (so that changing it later
        //    does not alter existing bookings)
        const [[cfgDias]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'dias_cancelacion'`) as any[];
        const [[cfgMascota]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'precio_mascota'`) as any[];
        const [[cfgDescuento]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'descuento_no_cancelable'`) as any[];
        const [[cfgComision]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'comision_cancelacion'`) as any[];
        const [[cfgIva]] = await pool.query(`SELECT valor FROM configuracion WHERE clave = 'iva_porcentaje'`) as any[];

        const diasCancelacion = parseInt(cfgDias?.valor || '30', 10);
        const precioMascotaNoche = parseFloat(cfgMascota?.valor || '10');
        // The percentage in force is copied: changing it tomorrow must not alter today's bookings
        const comisionPct = parseFloat(cfgComision?.valor) || 0;
        // VAT included in the price, copied like the rest of the conditions
        const ivaPct = ivaParaEstancia(noches, parseFloat(cfgIva?.valor ?? '10') || 0);

        // Booking with less notice than the cancellation window means that window is already
        // closed. Charging the flexible rate there would be charging extra for a right that never
        // exists, so the booking becomes non-refundable and gets its discount.
        const ventanaCancelacionAbierta = fechaLimiteCancelacion(fechaInicio, diasCancelacion) >= hoySinHora();
        const tarifaFinal = (esNoCancelable || !ventanaCancelacionAbierta) ? 'no_cancelable' : 'cancelable';

        // 4. Total price, computed on the server from the actual price of each day
        const round2 = (n: number) => Math.round(n * 100) / 100;
        const descuentoPct = (tarifaFinal === 'no_cancelable' && todosCancelables) ? (parseFloat(cfgDescuento?.valor) || 0) : 0;
        const precioHabitacion = diasRows.reduce((t: number, d: any) => t + Number(d.precio), 0);
        const descuentoEuros = round2(precioHabitacion * descuentoPct / 100);
        const precioMascotaTotal = conMascota ? noches * precioMascotaNoche : 0;

        // 5. Discount code, checked and counted inside a transaction: the code's row is locked, so
        //    two guests paying at the same time cannot both take its last use.
        const textoCodigo = req.body.codigoDescuento ? normalizarCodigo(req.body.codigoDescuento) : null;
        if (req.body.codigoDescuento && !textoCodigo) {
            return res.status(422).json({ error: MENSAJES_CODIGO.NO_EXISTE, motivo: 'NO_EXISTE' });
        }
        const tokenAcceso = crypto.randomBytes(32).toString('hex');
        // The wording of the terms the guest has just accepted, in the language they read them.
        // Not being able to store it must not lose the booking: it is logged and left empty.
        const idCondicionesVersion = await versionCondiciones(pool, clienteIdioma).catch(err => {
            console.error('[POST /api/reservas] Could not store the terms version:', err);
            return null;
        });
        const conexion = await pool.getConnection();
        let insertResult: any;
        let precio_total = 0;
        let descuentoCodigo = 0;
        try {
            await conexion.beginTransaction();
            let idCodigo: number | null = null;
            if (textoCodigo) {
                const [filas] = await conexion.query(
                    `SELECT ${COLUMNAS_CODIGO} FROM codigos_descuento WHERE codigo = ? FOR UPDATE`, [textoCodigo]
                ) as any[];
                const c = filas[0];
                const motivo: MotivoCodigo | null = !c ? 'NO_EXISTE' : comprobarCodigo(c, {
                    inicio: inicioSQL, fin: finSQL, noches, tarifa: esNoCancelable ? 'no_cancelable' : 'cancelable'
                }, await usosCodigo(c.id_codigo, conexion));
                if (motivo) {
                    await conexion.rollback();
                    return res.status(422).json({ error: MENSAJES_CODIGO[motivo], motivo });
                }
                // Off the accommodation after the non-refundable discount; never off the pet supplement
                descuentoCodigo = importeDescuentoCodigo(c, round2(precioHabitacion - descuentoEuros));
                idCodigo = c.id_codigo;
            }
            precio_total = round2(precioHabitacion - descuentoEuros - descuentoCodigo + precioMascotaTotal);
            if (precio_total < 1) {
                await conexion.rollback();
                return res.status(422).json({ error: MENSAJES_CODIGO.IMPORTE, motivo: 'IMPORTE' });
            }

            // 6. Insert the booking (it stays Pendiente until Stripe confirms the payment)
            const insertar = (codigo: string) => conexion.query(
                `INSERT INTO reservas
                   (codigo, id_usuario, cliente_nombre, cliente_apellidos, cliente_email, cliente_prefijo, cliente_telefono,
                    cliente_idioma, fecha_inicio, fecha_fin, n_personas, bebe, mascota, nota_adicional, precio_total, iva_pct,
                    id_codigo, codigo_descuento, descuento_codigo,
                    tipo_tarifa, descuento_aplicado, comision_cancelacion_pct, dias_cancelacion,
                    precio_mascota_noche, estado_pago, token_acceso, condiciones_aceptadas, id_condiciones_version)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, NOW(), ?)`,
                [codigo, null, nombre, apellidos, email, prefijo, telefono, clienteIdioma,
                 fechaInicio, fechaFin, numeroHuespedes, conBebe ? 1 : 0, conMascota ? 1 : 0, nota || null,
                 precio_total, ivaPct, idCodigo, idCodigo ? textoCodigo : null, idCodigo ? descuentoCodigo : null, tarifaFinal, descuentoPct, comisionPct, diasCancelacion,
                 precioMascotaNoche, tokenAcceso, idCondicionesVersion]
            ) as Promise<any[]>;
            // Random short code; drawing a repeated one is very unlikely, and then another is drawn
            for (let intento = 0; ; intento++) {
                try {
                    [insertResult] = await insertar(generarCodigoReserva());
                    break;
                } catch (err: any) {
                    if (err?.code !== 'ER_DUP_ENTRY' || !String(err?.sqlMessage || '').includes("codigo") || intento >= 4) throw err;
                }
            }
            await conexion.commit();
        } catch (err) {
            await conexion.rollback().catch(() => undefined);
            throw err;
        } finally {
            conexion.release();
        }
        const idReserva = insertResult.insertId;

        // 7. Stripe payment: create the Checkout session and return its URL to the frontend.
        //    Confirmation emails are NOT sent here, but from the webhook once the payment succeeds.
        //    It is mandatory: without a payment gateway the booking is not accepted,
        //    because confirming it without charging would block days with no payment guarantee.
        const stripe = getStripe();
        if (!stripe) {
            console.error('[POST /api/reservas] STRIPE_SECRET_KEY not set: cannot take payments');
            return res.status(503).json({ error: 'El pago no está disponible en este momento. Inténtalo más tarde o escríbenos.' });
        }

        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            // Card only (Apple Pay, Google Pay and Link included): it is authorised immediately.
            // Methods such as Klarna, Bancontact or SEPA debits confirm hours or days
            // later, and we do not want to accept a booking whose money has not arrived yet.
            payment_method_types: ['card'],
            customer_email: email,
            line_items: [{
                quantity: 1,
                price_data: {
                    currency: 'eur',
                    unit_amount: Math.round(precio_total * 100),
                    product_data: {
                        name: `M&H Torremolinos · ${fechaInicioFmt} → ${fechaFinFmt}`,
                        description: `${noches} noches · ${numeroHuespedes} huéspedes · Tarifa ${tarifaFinal === 'no_cancelable' ? 'No cancelable' : 'Cancelable'}${descuentoCodigo > 0 ? ` · Código ${textoCodigo}` : ''}${ivaPct > 0 ? ` · IVA ${ivaPct} % incluido` : ''}`
                    }
                }
            }],
            // Stripe generates a numbered PDF invoice the guest can download, which is also
            // archived in the Stripe dashboard. It does not replace a Spanish tax invoice
            // (no tax ID or VAT breakdown), but it works as proof of payment.
            invoice_creation: { enabled: true },
            metadata: { id_reserva: String(idReserva), ...(descuentoCodigo > 0 && textoCodigo ? { codigo_descuento: textoCodigo } : {}) },
            expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
            success_url: urlSitio(BASE_URL, '/book?pago=ok', clienteIdioma),
            cancel_url: urlSitio(BASE_URL, '/book?pago=cancelado', clienteIdioma)
        });

        await pool.query(
            `UPDATE reservas SET stripe_checkout_session_id = ? WHERE id_reserva = ?`,
            [session.id, idReserva]
        );

        // Confirmation emails are sent from the webhook, once the payment completes.
        // The token travels in the response, not in success_url: it is the booking's credential and in
        // the URL it would end up in the browser history and in Analytics once the visitor accepts cookies.
        return res.status(200).json({ url: session.url, token: tokenAcceso });

    } catch (err) {
        console.error('[POST /api/reservas]', err);
        return res.status(500).json({ error: 'Error interno al procesar la reserva' });
    }
});

// PUT /api/reservas/:id — edit by the administrator.
//
// What can and cannot be changed:
//   · Contact details, guests, cot, pet and notes → freely.
//   · Dates → only if the new range is free; the old days are released and the new ones
//     blocked. The amount already charged is NOT recalculated: any difference is handled
//     separately with a refund in Stripe.
//   · Price and payment status → never from here, so the database always
//     reflects what actually happened in Stripe.
router.put('/:id', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    const {
        cliente_nombre, cliente_apellidos, cliente_email, cliente_prefijo, cliente_telefono,
        n_personas, bebe, mascota, nota_admin, fecha_inicio, fecha_fin
    } = req.body;

    try {
        const [rows] = await pool.query(`SELECT * FROM reservas WHERE id_reserva = ?`, [id]) as any[];
        if (rows.length === 0) return res.status(404).json({ error: 'Reserva no encontrada' });
        const reserva = rows[0];

        const inicioActual = formatearFechaSQL(reserva.fecha_inicio);
        const finActual = formatearFechaSQL(reserva.fecha_fin);
        const inicioNuevo = fecha_inicio ? formatearFechaSQL(fecha_inicio) : inicioActual;
        const finNuevo = fecha_fin ? formatearFechaSQL(fecha_fin) : finActual;
        const cambianFechas = inicioNuevo !== inicioActual || finNuevo !== finActual;

        if (cambianFechas) {
            const noches = Math.round((new Date(finNuevo).getTime() - new Date(inicioNuevo).getTime()) / 86400000);
            if (noches < 1) return res.status(400).json({ error: 'El rango de fechas no es válido' });

            // The new range must be free, except for the days this booking already occupies
            const [diasRows] = await pool.query(
                `SELECT fecha, estado, id_reserva FROM disponibilidad WHERE fecha >= ? AND fecha < ?`,
                [inicioNuevo, finNuevo]
            ) as any[];

            const ocupado = diasRows.some((d: any) =>
                d.estado !== 'disponible' && String(d.id_reserva) !== String(id));
            if (diasRows.length !== noches || ocupado) {
                return res.status(409).json({ error: 'Las fechas nuevas no están disponibles' });
            }

            // Release the old days and block the new ones
            await pool.query(
                `UPDATE disponibilidad SET estado = 'disponible', fuente = 'local', id_reserva = NULL
                 WHERE id_reserva = ?`,
                [id]
            );
            if (reserva.estado_reserva === 'Confirmada') {
                await pool.query(
                    `UPDATE disponibilidad SET estado = 'reservada', fuente = 'local', id_reserva = ?
                     WHERE fecha >= ? AND fecha < ?`,
                    [id, inicioNuevo, finNuevo]
                );
            }
        }

        await pool.query(
            `UPDATE reservas SET
                cliente_nombre = ?, cliente_apellidos = ?, cliente_email = ?,
                cliente_prefijo = ?, cliente_telefono = ?,
                n_personas = ?, bebe = ?, mascota = ?, nota_admin = ?,
                fecha_inicio = ?, fecha_fin = ?
             WHERE id_reserva = ?`,
            [cliente_nombre ?? reserva.cliente_nombre, cliente_apellidos ?? reserva.cliente_apellidos,
             cliente_email ?? reserva.cliente_email, cliente_prefijo ?? reserva.cliente_prefijo,
             cliente_telefono ?? reserva.cliente_telefono,
             n_personas ?? reserva.n_personas, bebe ? 1 : 0, mascota ? 1 : 0,
             nota_admin ?? reserva.nota_admin, inicioNuevo, finNuevo, id]
        );

        return res.json({ mensaje: 'Reserva actualizada', fechasCambiadas: cambianFechas });
    } catch (err) {
        console.error('[PUT /api/reservas/:id]', err);
        return res.status(500).json({ error: 'Error al actualizar la reserva' });
    }
});

// POST /api/reservas/:id/reenviar-confirmacion — resends the email with the management link
// Admin: the exact terms a booking accepted (migration 022), as stored when it was made
router.get('/:id/condiciones', verificarAdmin, async (req, res) => {
    const id = parseInt(req.params['id'], 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Reserva no válida' });
    try {
        const [[fila]] = await pool.query(
            `SELECT r.codigo, r.condiciones_aceptadas, v.idioma, v.texto, v.creada
             FROM reservas r LEFT JOIN condiciones_versiones v ON v.id_version = r.id_condiciones_version
             WHERE r.id_reserva = ?`, [id]
        ) as any[];
        if (!fila) return res.status(404).json({ error: 'Reserva no encontrada' });
        if (!fila.texto) return res.status(404).json({ error: 'Esta reserva no tiene guardado el texto de las condiciones' });
        return res.json(fila);
    } catch (err) {
        console.error('[GET /api/reservas/:id/condiciones]', err);
        return res.status(500).json({ error: 'Error al obtener las condiciones' });
    }
});

router.post('/:id/reenviar-confirmacion', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await pool.query(`SELECT * FROM reservas WHERE id_reserva = ?`, [id]) as any[];
        if (rows.length === 0) return res.status(404).json({ error: 'Reserva no encontrada' });
        const r = rows[0];

        const c = correoConfirmacion(r, await horasEstancia(), true);
        if (!await enviarCorreoSinFallar(r.cliente_email, c.asunto, c.html, { adjuntos: c.adjuntos })) {
            return res.status(502).json({ error: 'No se pudo enviar el email. Revisa el servidor de correo.' });
        }

        return res.json({ mensaje: 'Email reenviado' });
    } catch (err) {
        console.error('[POST /api/reservas/:id/reenviar-confirmacion]', err);
        return res.status(500).json({ error: 'Error al reenviar el email' });
    }
});

router.put('/:id/estado', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    const { estado } = req.body;
    // Who cancels: 'cliente' (the guest asked for it, cancellation fees apply as in the terms) or
    // 'titular' (the owner cancels: double booking, damage... full refund, as section 5 promises)
    const porTitular = req.body?.motivo === 'titular';

    if (!ESTADOS_RESERVA.includes(estado)) {
        return res.status(400).json({ error: 'Estado no válido' });
    }

    try {
        // 1. Get the booking data
        const [rows] = await pool.query(`
            SELECT r.*,
                COALESCE(r.cliente_nombre,    u.nombre)    AS nombre,
                COALESCE(r.cliente_apellidos, u.apellidos) AS apellidos,
                COALESCE(r.cliente_email,     u.email)     AS email
            FROM reservas r
            LEFT JOIN usuarios u ON r.id_usuario = u.id_usuario
            WHERE r.id_reserva = ?
        `, [id]) as any[];

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Reserva no encontrada' });
        }

        const reserva = rows[0];
        const fechaInicio = new Date(reserva.fecha_inicio);
        const fechaFin = new Date(reserva.fecha_fin);
        const nombre = reserva.nombre;
        const apellidos = reserva.apellidos;
        const email = reserva.email;

        // 2. The requested change has to be allowed from the current state
        if (reserva.estado_reserva === estado) {
            return res.status(400).json({ error: `La reserva ya está en estado ${estado}` });
        }
        const permitidos = TRANSICIONES[reserva.estado_reserva] || [];
        if (!permitidos.includes(estado)) {
            return res.status(400).json({
                error: `No se puede pasar de ${reserva.estado_reserva} a ${estado}`
            });
        }
        if (estado === 'Finalizada' && new Date(reserva.fecha_fin) > new Date()) {
            return res.status(400).json({ error: 'La estancia todavía no ha terminado' });
        }

        const generarDiasArray = (inicio: Date, fin: Date) => {
            const dias = [];
            const actual = new Date(inicio);
            while (actual < fin) {
                dias.push(formatearFechaSQL(new Date(actual)));
                actual.setDate(actual.getDate() + 1);
            }
            return dias;
        };
        const dias = generarDiasArray(fechaInicio, fechaFin);

        // 3. When confirming: check availability BEFORE touching anything.
        //    If the state was saved first, a failure here left the booking "Confirmada"
        //    with its days unblocked: sold in the list and free in the calendar.
        if (estado === 'Confirmada') {
            const placeholders = dias.map(() => '?').join(',');
            const [disponibles] = await pool.query(`
                SELECT id_disponibilidad FROM disponibilidad
                WHERE fecha IN (${placeholders}) AND estado = 'disponible'
            `, dias) as any[];

            if (disponibles.length !== dias.length) {
                return res.status(409).json({ error: 'Uno o más días ya no están disponibles' });
            }
        }

        // 4. Refund in Stripe before changing the state: if Stripe fails, the booking is left alone
        let reembolsado = false;
        let importeDevuelto = 0;
        if (['Rechazada', 'Cancelada'].includes(estado) && reserva.estado_pago === 'pagado' && reserva.stripe_payment_intent_id) {
            const stripe = getStripe();
            if (!stripe) {
                return res.status(503).json({ error: 'No se puede reembolsar: Stripe no está configurado' });
            }
            const pagado = Number(reserva.importe_pagado ?? reserva.precio_total);
            const comisionAplicada = porTitular ? 0 : calcularComision(pagado, reserva.comision_cancelacion_pct);
            importeDevuelto = Math.round((pagado - comisionAplicada) * 100) / 100;
            try {
                await stripe.refunds.create({
                    payment_intent: reserva.stripe_payment_intent_id,
                    amount: Math.round(importeDevuelto * 100)
                });
                await pool.query(`UPDATE reservas SET estado_pago = 'reembolsado' WHERE id_reserva = ?`, [id]);
                reembolsado = true;
            } catch (err) {
                console.error('[PUT /api/reservas/:id/estado] refund failed:', err);
                return res.status(500).json({ error: 'Error al reembolsar el pago en Stripe. El estado no se ha cambiado.' });
            }
        }

        // 5. Now it is safe to save the state
        await pool.query(`UPDATE reservas SET estado_reserva = ? WHERE id_reserva = ?`, [estado, id]);

        // 6. When confirming: block the days and notify the guest
        if (estado === 'Confirmada') {
            // A custom offer's days are held for it: they are taken too, and the offer is paid
            for (const fecha of dias) {
                await pool.query(`
                    UPDATE disponibilidad
                    SET estado = 'reservada', fuente = 'local', id_reserva = ?, id_oferta = NULL
                    WHERE fecha = ? AND (estado = 'disponible' OR (estado = 'cerrada' AND id_oferta = ?))
                `, [id, fecha, reserva.id_oferta ?? null]);
            }
            if (reserva.id_oferta) {
                await pool.query(
                    `UPDATE ofertas SET estado = 'pagada', id_reserva = ? WHERE id_oferta = ? AND estado = 'pendiente'`,
                    [id, reserva.id_oferta]
                );
            }

            // Email to the guest: the same confirmation as after an online payment
            const [[actual]] = await pool.query(`SELECT * FROM reservas WHERE id_reserva = ?`, [id]) as any[];
            const c = correoConfirmacion(actual, await horasEstancia());
            await enviarCorreoSinFallar(actual.cliente_email, c.asunto, c.html, { adjuntos: c.adjuntos });
        }

        if (['Rechazada', 'Cancelada'].includes(estado)) {
            for (const fecha of dias) {
                await pool.query(`
                    UPDATE disponibilidad
                    SET estado = 'disponible', fuente = 'local', id_reserva = NULL
                    WHERE fecha = ? AND id_reserva = ?
                `, [fecha, id]);
            }

            // 'Rechazada' can no longer be reached (see TRANSICIONES), so only cancellations get here
            const pagadoAdmin = Number(reserva.importe_pagado ?? reserva.precio_total) || 0;
            const reembolso = reembolsado
                ? { pagado: pagadoAdmin, comision: Math.round((pagadoAdmin - importeDevuelto) * 100) / 100, devuelto: importeDevuelto }
                : null;
            const c = correoCancelacion(reserva, reembolso, porTitular);
            await enviarCorreoSinFallar(reserva.cliente_email, c.asunto, c.html);
        }

        return res.json({ mensaje: 'Estado actualizado correctamente' });
    } catch (err) {
        console.error('[PUT /api/reservas/:id/estado]', err);
        return res.status(500).json({ error: 'Error al actualizar el estado de la reserva' });
    }
});

export default router;
