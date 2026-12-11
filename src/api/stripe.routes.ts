// Stripe integration: payment webhook, reconciliation and confirmation emails.
// Card payment is mandatory: without STRIPE_SECRET_KEY no bookings can be accepted.
import express from 'express';
import Stripe from 'stripe';
import { pool } from '../db.js';
import { enviarCorreoSinFallar } from './utils/mailer.js';
import { importeEmail, fechaCorta } from './utils/emailTemplate.js';
import { ADMIN_EMAILS, correoAdmin, correoConfirmacion, correoConflicto, filasAdmin, codigoVisible } from './utils/correosReserva.js';
import { horasEstancia } from './utils/horasEstancia.js';

const router = express.Router();

let stripeClient: Stripe | null = null;

export function getStripe(): Stripe | null {
    const key = process.env['STRIPE_SECRET_KEY'];
    if (!key) return null;
    if (!stripeClient) stripeClient = new Stripe(key);
    return stripeClient;
}

export const BASE_URL = process.env['BASE_URL'] || 'https://www.mhtorremolinos.com';

function formatearFechaSQL(fecha: Date): string {
    const dia = fecha.getDate().toString().padStart(2, '0');
    const mes = (fecha.getMonth() + 1).toString().padStart(2, '0');
    const año = fecha.getFullYear();
    return `${año}-${mes}-${dia}`;
}

function generarDiasArray(inicio: Date, fin: Date): string[] {
    const dias = [];
    const actual = new Date(inicio);
    while (actual < fin) {
        dias.push(formatearFechaSQL(new Date(actual)));
        actual.setDate(actual.getDate() + 1);
    }
    return dias;
}

// GET /api/stripe/config — checks that the payment gateway is configured (diagnostics)
router.get('/config', (_req, res) => {
    res.json({ activo: !!process.env['STRIPE_SECRET_KEY'] });
});

// POST /api/stripe/webhook — Stripe events (raw body to verify the signature)
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    const stripe = getStripe();
    const whsec = process.env['STRIPE_WEBHOOK_SECRET'];
    if (!stripe || !whsec) return res.status(503).send('Stripe no configurado');

    let event: Stripe.Event;
    try {
        event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'] as string, whsec);
    } catch (err: any) {
        console.error('[stripe webhook] invalid signature:', err.message);
        return res.status(400).send(`Webhook error: ${err.message}`);
    }

    try {
        if (event.type === 'checkout.session.completed') {
            await procesarPagoCompletado(stripe, event.data.object as Stripe.Checkout.Session);
        } else if (event.type === 'checkout.session.expired') {
            await procesarSesionExpirada(event.data.object as Stripe.Checkout.Session);
        }
        return res.json({ received: true });
    } catch (err) {
        console.error('[stripe webhook]', err);
        return res.status(500).json({ error: 'Error interno al procesar el evento' });
    }
});

async function procesarPagoCompletado(stripe: Stripe, session: Stripe.Checkout.Session): Promise<void> {
    const idReserva = parseInt(session.metadata?.['id_reserva'] || '0', 10);
    if (!idReserva) return;

    const [rows] = await pool.query(`SELECT * FROM reservas WHERE id_reserva = ?`, [idReserva]) as any[];
    if (rows.length === 0) return;
    const reserva = rows[0];

    // The event can arrive before the payment has been collected. It is only confirmed once the money is in.
    if (session.payment_status !== 'paid') {
        console.warn(`[stripe] session ${session.id} completed but payment_status=${session.payment_status}; booking #${idReserva} is not confirmed`);
        return;
    }

    // The booking is no longer pending. Either the event is a Stripe retry for something already
    // processed (nothing to do), or money has come in for a booking that can no longer be
    // honoured: the days were cancelled in the meantime. Then it must be refunded, never ignored.
    if (reserva.estado_reserva !== 'Pendiente') {
        const yaCobrada = reserva.estado_pago === 'pagado' || reserva.estado_pago === 'reembolsado';
        if (yaCobrada) return; // retry of an already processed event

        const piId = typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id || null;

        console.warn(`[stripe] payment received for booking #${idReserva}, which is ${reserva.estado_reserva}. Refunding.`);
        if (piId) {
            try {
                await stripe.refunds.create({ payment_intent: piId });
                await pool.query(
                    `UPDATE reservas SET estado_pago = 'reembolsado', stripe_payment_intent_id = ?, importe_pagado = ?,
                        comision_cancelacion_pct = 0
                     WHERE id_reserva = ?`,
                    [piId, (session.amount_total ?? 0) / 100, idReserva]
                );
            } catch (err) {
                console.error(`[stripe] could not refund the orphan payment of booking #${idReserva}:`, err);
            }
        }

        for (const admin of ADMIN_EMAILS) {
            await enviarCorreoSinFallar(admin, `Pago recibido de una reserva ${reserva.estado_reserva} — #${idReserva}`, correoAdmin(
                'Pago en una reserva que no estaba pendiente',
                `Ha entrado un pago de <strong>${importeEmail((session.amount_total ?? 0) / 100, 'es')}</strong> para la reserva ${codigoVisible(reserva)} (#${idReserva}), que ya estaba en estado <strong>${reserva.estado_reserva}</strong>. Se ha reembolsado automáticamente. Conviene revisarlo en el panel de Stripe.`
            ));
        }
        return;
    }

    const paymentIntentId = typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id || null;
    const importePagado = (session.amount_total ?? 0) / 100;

    // Guest country: billing address and, if Stripe did not ask for it, the card's issuing country.
    // It must never prevent the booking from being confirmed.
    // The actual Stripe fee is stored as well: it is not used for the refund (which uses the
    // agreed percentage) but it shows whether that percentage covers the real cost.
    let paisCliente: string | null = session.customer_details?.address?.country ?? null;
    let comisionReal: number | null = null;
    if (paymentIntentId) {
        try {
            const pi = await stripe.paymentIntents.retrieve(paymentIntentId, {
                expand: ['latest_charge.balance_transaction']
            });
            const charge: any = pi.latest_charge;
            paisCliente = paisCliente ?? charge?.payment_method_details?.card?.country ?? null;
            const bt = charge?.balance_transaction;
            if (bt && typeof bt.fee === 'number') comisionReal = bt.fee / 100;
        } catch (err) {
            console.warn('[stripe webhook] could not read the charge details:', err);
        }
    }
    if (paisCliente || comisionReal !== null) {
        await pool.query(
            `UPDATE reservas SET cliente_pais = COALESCE(?, cliente_pais), comision_stripe = COALESCE(?, comision_stripe)
             WHERE id_reserva = ?`,
            [paisCliente, comisionReal, idReserva]
        );
    }

    const dias = generarDiasArray(new Date(reserva.fecha_inicio), new Date(reserva.fecha_fin));

    // Check the days are still available (another guest may have booked while this one paid).
    // A custom offer's days are held for it (closed with its id), and they count as available;
    // but only while the offer is still pending: a withdrawn or expired offer is not honoured.
    const idOferta = reserva.id_oferta ?? null;
    let ofertaValida = true;
    if (idOferta) {
        const [[oferta]] = await pool.query(`SELECT estado FROM ofertas WHERE id_oferta = ?`, [idOferta]) as any[];
        ofertaValida = oferta?.estado === 'pendiente';
    }
    const placeholders = dias.map(() => '?').join(',');
    const [disponibles] = await pool.query(
        `SELECT id_disponibilidad FROM disponibilidad WHERE fecha IN (${placeholders})
           AND (estado = 'disponible' OR (estado = 'cerrada' AND id_oferta = ?))`,
        [...dias, idOferta]
    ) as any[];

    if (!ofertaValida || disponibles.length !== dias.length) {
        // Conflict: automatic refund
        if (paymentIntentId) {
            await stripe.refunds.create({ payment_intent: paymentIntentId });
        }
        await pool.query(
            `UPDATE reservas SET estado_reserva = 'Cancelada', estado_pago = 'reembolsado',
                comision_cancelacion_pct = 0,
                stripe_checkout_session_id = ?, stripe_payment_intent_id = ?, importe_pagado = ?
             WHERE id_reserva = ?`,
            [session.id, paymentIntentId, importePagado, idReserva]
        );

        // Emails go out once the refund and the state are saved; a failed email is only logged
        const c = correoConflicto(reserva, importePagado);
        await enviarCorreoSinFallar(reserva.cliente_email, c.asunto, c.html);
        for (const admin of ADMIN_EMAILS) {
            await enviarCorreoSinFallar(admin, `Conflicto de reserva reembolsado — #${idReserva}`, correoAdmin(
                'Conflicto de fechas: pago reembolsado',
                `La reserva se pagó pero las fechas ya no estaban disponibles. Se ha reembolsado automáticamente ${importeEmail(importePagado, 'es')}.`,
                filasAdmin(reserva)
            ));
        }
        return;
    }

    // Confirm: mark the days as booked and update the booking
    for (const fecha of dias) {
        await pool.query(
            `UPDATE disponibilidad SET estado = 'reservada', fuente = 'local', id_reserva = ?, id_oferta = NULL
             WHERE fecha = ? AND (estado = 'disponible' OR (estado = 'cerrada' AND id_oferta = ?))`,
            [idReserva, fecha, idOferta]
        );
    }
    if (idOferta) {
        await pool.query(
            `UPDATE ofertas SET estado = 'pagada', id_reserva = ? WHERE id_oferta = ? AND estado = 'pendiente'`,
            [idReserva, idOferta]
        );
    }

    await pool.query(
        `UPDATE reservas SET estado_reserva = 'Confirmada', estado_pago = 'pagado',
            stripe_checkout_session_id = ?, stripe_payment_intent_id = ?, importe_pagado = ?
         WHERE id_reserva = ?`,
        [session.id, paymentIntentId, importePagado, idReserva]
    );

    // From here on the booking is confirmed. A failed email must not make the webhook fail:
    // Stripe would retry, find the booking already confirmed and never send it again.
    const confirmada = { ...reserva, importe_pagado: importePagado };
    const horas = await horasEstancia();
    const c = correoConfirmacion(confirmada, horas);
    const enviado = await enviarCorreoSinFallar(reserva.cliente_email, c.asunto, c.html, { adjuntos: c.adjuntos });

    for (const admin of ADMIN_EMAILS) {
        await enviarCorreoSinFallar(admin, `Nueva reserva pagada — ${reserva.cliente_nombre} (${fechaCorta(reserva.fecha_inicio, 'es')})`, correoAdmin(
            'Nueva reserva confirmada y pagada',
            enviado ? '' : '<strong>No se pudo enviar el correo de confirmación al huésped.</strong> Reenvíalo desde el panel con el botón de reenviar.',
            filasAdmin(confirmada, [['Pagado', `<span style="color:#2d6a00;">${importeEmail(importePagado, 'es')}</span>`]])
        ));
    }
}

// Safety net in case the server was down when Stripe sent the webhook.
// For every booking still pending, Stripe is asked for the truth:
//   paid     -> confirmed as the webhook would have done (procesarPagoCompletado is idempotent)
//   expired  -> cancelled
//   open     -> left alone, the guest may still be paying
export async function reconciliarReservasPendientes(): Promise<void> {
    const stripe = getStripe();
    if (!stripe) return;

    try {
        const [rows] = await pool.query(
            `SELECT id_reserva, stripe_checkout_session_id FROM reservas
             WHERE estado_reserva = 'Pendiente' AND estado_pago = 'pendiente'
               AND stripe_checkout_session_id IS NOT NULL
               AND fecha_creacion < (NOW() - INTERVAL 30 MINUTE)`
        ) as any[];

        if (rows.length === 0) return;
        console.log(`[reconciliation] checking ${rows.length} pending booking(s) in Stripe`);

        for (const fila of rows) {
            try {
                const session = await stripe.checkout.sessions.retrieve(fila.stripe_checkout_session_id);

                if (session.payment_status === 'paid') {
                    console.log(`[reconciliation] booking #${fila.id_reserva} was actually paid, confirming`);
                    await procesarPagoCompletado(stripe, session);
                } else if (session.status === 'expired') {
                    await procesarSesionExpirada(session);
                    console.log(`[reconciliation] booking #${fila.id_reserva} cancelled (session expired)`);
                }
            } catch (err) {
                console.error(`[reconciliation] error with booking #${fila.id_reserva}:`, err);
            }
        }
    } catch (err) {
        console.error('[reconciliation] general error:', err);
    }
}

async function procesarSesionExpirada(session: Stripe.Checkout.Session): Promise<void> {
    const idReserva = parseInt(session.metadata?.['id_reserva'] || '0', 10);
    if (!idReserva) return;
    // Only cancel if the payment is still pending
    await pool.query(
        `UPDATE reservas SET estado_reserva = 'Cancelada' WHERE id_reserva = ? AND estado_reserva = 'Pendiente' AND estado_pago = 'pendiente'`,
        [idReserva]
    );
}

export default router;
