import { describe, expect, it } from 'vitest';
import {
	buzon, configurar, dias, enDias, estados, filas, leerReserva, pedir, reservar, solicitud, stripe,
} from '../support/harness.js';

const intentar = (cambios = {}) => pedir('POST', '/api/reservas', solicitud(cambios));
const cobrado = () => (stripe.crearSesion.mock.calls.at(-1)![0] as any).line_items[0].price_data.unit_amount / 100;

describe('price of a booking', () => {
	it('adds up the nights at the price of each day', async () => {
		await dias(enDias(95), enDias(97), { precio: 130.5 });
		const r = await reservar();
		expect(Number(r.precio_total)).toBe(5 * 100 + 2 * 130.5);
		expect(cobrado()).toBe(761);
	});

	it('takes the non-refundable discount off', async () => {
		const r = await reservar({ tipo_tarifa: 'no_cancelable' });
		expect(r).toMatchObject({ tipo_tarifa: 'no_cancelable', precio_total: '630.00', descuento_aplicado: '10.00' });
	});

	it('adds the pet per night, without any discount on it', async () => {
		const r = await reservar({ tipo_tarifa: 'no_cancelable', conMascota: true });
		expect(r).toMatchObject({ mascota: 1, precio_total: '700.00' }); // 630 + 7 × 10
	});

	it('ignores the price and the discount sent by the browser', async () => {
		const r = await reservar({ precio_total: 1, descuento_aplicado: 99, numeroNoches: 1 });
		expect(r.precio_total).toBe('700.00');
		expect(cobrado()).toBe(700);
	});

	it('gives no discount when the dates only allow the non-refundable rate', async () => {
		await dias(enDias(92), enDias(93), { cancelable: 0 });
		const r = await reservar({ tipo_tarifa: 'no_cancelable' });
		expect(r).toMatchObject({ precio_total: '700.00', descuento_aplicado: '0.00' });
	});

	it('stores the VAT rate: 10 % up to 30 nights, exempt beyond', async () => {
		expect((await reservar({ fechaInicio: enDias(60), fechaFin: enDias(90) })).iva_pct).toBe('10.00');
		expect((await reservar({ fechaInicio: enDias(60), fechaFin: enDias(91), tipo_tarifa: 'no_cancelable' })).iva_pct).toBe('0.00');
	});
});

describe('rate of a booking', () => {
	it('is flexible while there is still time to cancel', async () => {
		expect((await reservar({ fechaInicio: enDias(30), fechaFin: enDias(37) })).tipo_tarifa).toBe('cancelable');
	});

	it('becomes non-refundable, with its discount, once that time has passed', async () => {
		const r = await reservar({ fechaInicio: enDias(29), fechaFin: enDias(36) });
		expect(r).toMatchObject({ tipo_tarifa: 'no_cancelable', precio_total: '630.00' });
	});

	it('cannot be flexible on days or stays that do not allow it', async () => {
		expect((await intentar({ fechaInicio: enDias(60), fechaFin: enDias(91) })).estado).toBe(400);
		await dias(enDias(92), enDias(93), { cancelable: 0 });
		expect((await intentar()).estado).toBe(400);
	});

	it('keeps the terms in force when it was made', async () => {
		const { id_reserva } = await reservar();
		await configurar({ dias_cancelacion: '7', comision_cancelacion: '50', precio_mascota: '99', iva_porcentaje: '21' });
		expect(await leerReserva(id_reserva)).toMatchObject({
			dias_cancelacion: 30, comision_cancelacion_pct: '2.00', precio_mascota_noche: '10.00', iva_pct: '10.00',
		});
	});
});

describe('what is not accepted', () => {
	it.each([
		['without passing reCAPTCHA', { recaptcha: 'robot' }, 400],
		['without accepting the terms', { aceptaCondiciones: false }, 400],
		['for more guests than fit', { huespedes: 6 }, 400],
		['for nobody', { huespedes: 0 }, 400],
		['for fewer nights than the minimum', { fechaFin: enDias(93) }, 400],
		['for more nights than the maximum', { fechaInicio: enDias(60), fechaFin: enDias(121), tipo_tarifa: 'no_cancelable' }, 400],
		['with the dates the wrong way round', { fechaInicio: enDias(97), fechaFin: enDias(90) }, 400],
		['without dates', { fechaInicio: undefined, fechaFin: undefined }, 400],
		['starting today', { fechaInicio: enDias(0), fechaFin: enDias(7), tipo_tarifa: 'no_cancelable' }, 409],
		['beyond the end of the calendar', { fechaInicio: enDias(147), fechaFin: enDias(154) }, 409],
	])('a booking %s', async (_caso, cambios, estado) => {
		expect((await intentar(cambios)).estado).toBe(estado);
		expect(await filas(`SELECT 1 FROM reservas`)).toHaveLength(0);
		expect(stripe.crearSesion).not.toHaveBeenCalled();
	});

	it.each(['reservada', 'cerrada', 'booking', 'airbnb'])('a stay with one day "%s"', async estado => {
		await dias(enDias(96), enDias(97), { estado });
		expect((await intentar()).estado).toBe(409);
	});

	it('but the day of the check-out can be taken: that night is not slept', async () => {
		await dias(enDias(97), enDias(98), { estado: 'reservada' });
		expect((await intentar()).estado).toBe(200);
	});
});

describe('a new booking', () => {
	it('waits for the payment: it holds no days and sends no email', async () => {
		const r = await reservar();
		expect(r).toMatchObject({ estado_reserva: 'Pendiente', estado_pago: 'pendiente' });
		expect(r.stripe_checkout_session_id).toMatch(/^cs_test_/);
		expect(await estados(enDias(90), enDias(97))).toEqual(['disponible']);
		expect(buzon).toHaveLength(0);
	});

	it('keeps the wording of the terms that were accepted', async () => {
		const a = await reservar({ idioma: 'de' });
		const b = await reservar({ idioma: 'de' });
		const [version] = await filas(`SELECT idioma, texto FROM condiciones_versiones WHERE id_version = ?`, [a.id_condiciones_version]);
		expect(version.idioma).toBe('de');
		expect(version.texto.length).toBeGreaterThan(500);
		expect(b.id_condiciones_version).toBe(a.id_condiciones_version); // the same wording is stored once
	});

	it('keeps the private link out of what is sent to Stripe', async () => {
		const r = await reservar();
		expect(JSON.stringify(stripe.crearSesion.mock.calls)).not.toContain(r.token_acceso);
	});
});
