import { describe, expect, it } from 'vitest';
import { reconciliarReservasPendientes } from '../../src/api/stripe.routes.js';
import {
	buzon, correosA, dias, enDias, estados, leerReserva, pagar, pool, reservar, reservarYPagar, sesionStripe, stripe, webhook,
} from '../support/harness.js';

const [inicio, fin] = [enDias(90), enDias(97)];

describe('when the payment arrives', () => {
	it('the booking is confirmed, its days are sold and the guest is told', async () => {
		const r = await reservarYPagar();
		expect(r).toMatchObject({
			estado_reserva: 'Confirmada', estado_pago: 'pagado', importe_pagado: '700.00', cliente_pais: 'NO', comision_stripe: '12.34',
		});
		expect(await estados(inicio, fin)).toEqual(['reservada']);
		expect(await estados(fin, enDias(98))).toEqual(['disponible']);
		expect(correosA('kari@example.test')).toHaveLength(1);
		expect(correosA('kari@example.test')[0].asunto).toContain(`MH-${r.codigo}`);
	});

	it('a repeated notice from Stripe changes nothing', async () => {
		await reservarYPagar();
		const enviados = buzon.length;
		expect((await pagar()).estado).toBe(200);
		expect(buzon).toHaveLength(enviados);
		expect(stripe.devolver).not.toHaveBeenCalled();
	});

	it('nothing is confirmed until the money is in', async () => {
		const { id_reserva } = await reservar();
		await pagar({ payment_status: 'unpaid' });
		expect((await leerReserva(id_reserva)).estado_reserva).toBe('Pendiente');
		expect(await estados(inicio, fin)).toEqual(['disponible']);
	});

	it('a notice that Stripe did not sign is refused', async () => {
		const { id_reserva } = await reservar();
		const r = await webhook('checkout.session.completed', sesionStripe(), 'whsec_someone_else');
		expect(r.estado).toBe(400);
		expect((await leerReserva(id_reserva)).estado_reserva).toBe('Pendiente');
	});
});

describe('when the dates were taken while the guest was paying', () => {
	it('the second guest gets everything back and the first one keeps the days', async () => {
		const primera = await reservar();
		const sesionPrimera = sesionStripe();
		const segunda = await reservar({ email: 'second@example.test', idioma: 'en' });
		const sesionSegunda = sesionStripe();

		await webhook('checkout.session.completed', sesionPrimera);
		await webhook('checkout.session.completed', sesionSegunda);

		expect((await leerReserva(primera.id_reserva)).estado_reserva).toBe('Confirmada');
		expect(await leerReserva(segunda.id_reserva)).toMatchObject({ estado_reserva: 'Cancelada', estado_pago: 'reembolsado' });
		expect(stripe.devolver).toHaveBeenCalledExactlyOnceWith({ payment_intent: sesionSegunda.payment_intent });
		expect(correosA('second@example.test')).toHaveLength(1);
	});

	it('also if it was Booking.com that took one of them', async () => {
		const { id_reserva } = await reservar();
		await dias(enDias(93), enDias(94), { estado: 'booking', fuente: 'booking' });
		await pagar();
		expect((await leerReserva(id_reserva)).estado_pago).toBe('reembolsado');
		expect(await estados(enDias(93), enDias(94))).toEqual(['booking']);
	});

	it('a payment for a booking already cancelled goes back, once', async () => {
		const { id_reserva } = await reservar();
		await webhook('checkout.session.expired', sesionStripe({ status: 'expired', payment_status: 'unpaid' }));
		expect((await leerReserva(id_reserva)).estado_reserva).toBe('Cancelada');
		await pagar();
		await pagar();
		expect(stripe.devolver).toHaveBeenCalledOnce();
		expect(await estados(inicio, fin)).toEqual(['disponible']);
	});
});

describe('if the notice from Stripe never arrived', () => {
	const haceUnaHora = (id: number) => pool.query(`UPDATE reservas SET fecha_creacion = NOW() - INTERVAL 1 HOUR WHERE id_reserva = ?`, [id]);

	it('a paid booking is confirmed later', async () => {
		const { id_reserva } = await reservar();
		await haceUnaHora(id_reserva);
		stripe.leerSesion.mockResolvedValue(sesionStripe() as any);
		await reconciliarReservasPendientes();
		expect((await leerReserva(id_reserva)).estado_reserva).toBe('Confirmada');
	});

	it('an abandoned one is cancelled, but not while the guest may still be paying', async () => {
		const { id_reserva } = await reservar();
		stripe.leerSesion.mockResolvedValue(sesionStripe({ status: 'expired', payment_status: 'unpaid' }) as any);
		await reconciliarReservasPendientes();
		expect((await leerReserva(id_reserva)).estado_reserva).toBe('Pendiente');
		await haceUnaHora(id_reserva);
		await reconciliarReservasPendientes();
		expect((await leerReserva(id_reserva)).estado_reserva).toBe('Cancelada');
	});
});
