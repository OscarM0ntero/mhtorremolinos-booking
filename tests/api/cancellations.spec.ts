import { describe, expect, it } from 'vitest';
import {
	correosA, enDias, estados, leerReserva, pedir, pedirAdmin, pedirCliente, pool, reservar, reservarYPagar, stripe,
} from '../support/harness.js';

const cancelar = (token: string) => pedir('POST', `/api/reservas/token/${token}/cancelar`);

describe('a guest cancels from the private link', () => {
	it('gets the money back less the fee, and the days are free again', async () => {
		const r = await reservarYPagar();
		expect((await cancelar(r.token_acceso)).estado).toBe(200);
		// 700 € less 2 %, in cents
		expect(stripe.devolver).toHaveBeenCalledExactlyOnceWith({ payment_intent: r.stripe_payment_intent_id, amount: 68600 });
		expect(await leerReserva(r.id_reserva)).toMatchObject({ estado_reserva: 'Cancelada', estado_pago: 'reembolsado' });
		expect(await estados(enDias(90), enDias(97))).toEqual(['disponible']);
		expect(correosA('kari@example.test')).toHaveLength(2); // confirmation and cancellation
	});

	it('is shown beforehand exactly what will be refunded', async () => {
		const r = await reservarYPagar();
		const { json } = await pedir('GET', `/api/reservas/token/${r.token_acceso}`);
		expect(json).toMatchObject({
			puede_cancelar: true, comision_cancelacion: 14, importe_reembolsable: 686, fecha_limite_cancelacion: enDias(60),
		});
	});

	it('can do it on the last day of the term, not the day after', async () => {
		const ultimoDia = await reservarYPagar({ fechaInicio: enDias(30), fechaFin: enDias(37) });
		expect((await cancelar(ultimoDia.token_acceso)).estado).toBe(200);

		const tarde = await reservarYPagar();
		await pool.query(`UPDATE reservas SET fecha_inicio = ?, fecha_fin = ? WHERE id_reserva = ?`, [enDias(29), enDias(36), tarde.id_reserva]);
		expect((await cancelar(tarde.token_acceso)).estado).toBe(400);
	});

	it('cannot with the non-refundable rate, before paying, or twice', async () => {
		const noReembolsable = await reservarYPagar({ tipo_tarifa: 'no_cancelable' });
		expect((await cancelar(noReembolsable.token_acceso)).estado).toBe(400);

		const sinPagar = await reservar({ fechaInicio: enDias(60), fechaFin: enDias(67) });
		expect((await cancelar(sinPagar.token_acceso)).estado).toBe(400);

		const pagada = await reservarYPagar({ fechaInicio: enDias(70), fechaFin: enDias(77) });
		await cancelar(pagada.token_acceso);
		expect((await cancelar(pagada.token_acceso)).estado).toBe(400);
		expect(stripe.devolver).toHaveBeenCalledOnce();
	});

	it('loses nothing if Stripe fails: the booking stays as it was', async () => {
		const r = await reservarYPagar();
		stripe.devolver.mockRejectedValueOnce(new Error('Stripe is down'));
		expect((await cancelar(r.token_acceso)).estado).toBe(500);
		expect(await leerReserva(r.id_reserva)).toMatchObject({ estado_reserva: 'Confirmada', estado_pago: 'pagado' });
		expect(await estados(enDias(90), enDias(97))).toEqual(['reservada']);
	});
});

describe('the private link', () => {
	it('does not open without the right token', async () => {
		await reservarYPagar();
		expect((await pedir('GET', `/api/reservas/token/${'a'.repeat(64)}`)).estado).toBe(404);
		expect((await cancelar('1')).estado).toBe(404);
	});

	it('does not give away internal data', async () => {
		const r = await reservarYPagar();
		const { json, texto } = await pedir('GET', `/api/reservas/token/${r.token_acceso}`);
		expect(json).not.toHaveProperty('id_reserva');
		expect(texto).not.toContain('pi_test');
		expect(texto).not.toContain('cs_test');
	});
});

describe('the owner cancels from the panel', () => {
	const cambiar = (id: number, cuerpo: any) => pedirAdmin('PUT', `/api/reservas/${id}/estado`, cuerpo);

	it('refunds everything when it is the owner who cancels', async () => {
		const r = await reservarYPagar({ tipo_tarifa: 'no_cancelable' });
		expect((await cambiar(r.id_reserva, { estado: 'Cancelada', motivo: 'titular' })).estado).toBe(200);
		expect(stripe.devolver).toHaveBeenCalledExactlyOnceWith({ payment_intent: r.stripe_payment_intent_id, amount: 63000 });
		expect(await estados(enDias(90), enDias(97))).toEqual(['disponible']);
	});

	it('withholds the fee when the guest asked for it', async () => {
		const r = await reservarYPagar();
		await cambiar(r.id_reserva, { estado: 'Cancelada' });
		expect(stripe.devolver).toHaveBeenCalledExactlyOnceWith({ payment_intent: r.stripe_payment_intent_id, amount: 68600 });
	});

	it('cannot bring a cancelled booking back, nor finish one that has not ended', async () => {
		const r = await reservarYPagar();
		expect((await cambiar(r.id_reserva, { estado: 'Finalizada' })).estado).toBe(400);
		await cambiar(r.id_reserva, { estado: 'Cancelada' });
		expect((await cambiar(r.id_reserva, { estado: 'Confirmada' })).estado).toBe(400);
	});

	it('is the only one who can', async () => {
		const r = await reservarYPagar();
		const ruta = `/api/reservas/${r.id_reserva}/estado`;
		expect((await pedir('PUT', ruta, { estado: 'Cancelada' })).estado).toBe(401);
		expect((await pedirCliente('PUT', ruta, { estado: 'Cancelada' })).estado).toBe(403);
		expect((await pedir('GET', '/api/reservas')).estado).toBe(401);
		expect(stripe.devolver).not.toHaveBeenCalled();
	});
});

describe('the owner moves a booking to other dates', () => {
	const mover = (id: number, desde: number, hasta: number) =>
		pedirAdmin('PUT', `/api/reservas/${id}`, { fecha_inicio: enDias(desde), fecha_fin: enDias(hasta) });

	it('frees the old days and takes the new ones, even if they overlap', async () => {
		const r = await reservarYPagar();
		expect((await mover(r.id_reserva, 93, 100)).estado).toBe(200);
		expect(await estados(enDias(90), enDias(93))).toEqual(['disponible']);
		expect(await estados(enDias(93), enDias(100))).toEqual(['reservada']);
	});

	it('not onto the days of another booking', async () => {
		const r = await reservarYPagar();
		await reservarYPagar({ fechaInicio: enDias(97), fechaFin: enDias(104) });
		expect((await mover(r.id_reserva, 93, 100)).estado).toBe(409);
		expect(await estados(enDias(90), enDias(104))).toEqual(['reservada']);
	});
});
