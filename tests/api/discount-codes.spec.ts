import { beforeEach, describe, expect, it } from 'vitest';
import { enDias, fila, filas, pedir, pedirAdmin, pool, reservar, reservarYPagar, solicitud, stripe } from '../support/harness.js';

const crear = (cambios = {}) =>
	pedirAdmin('POST', '/api/codigos', { codigo: 'WINTER5', tipo: 'porcentaje', valor: 5, valido_cancelable: true, ...cambios });
const intentar = (cambios = {}) => pedir('POST', '/api/reservas', solicitud({ codigoDescuento: 'WINTER5', ...cambios }));
const validar = (codigo: string, cabeceras = {}) =>
	pedir('POST', '/api/codigos/validar', { codigo, fechaInicio: enDias(90), fechaFin: enDias(97) }, cabeceras);

describe('a booking with a discount code', () => {
	beforeEach(async () => {
		expect((await crear()).estado).toBeLessThan(300);
	});

	it('takes it off the accommodation, after the non-refundable discount and never off the pet', async () => {
		const r = await reservar({ codigoDescuento: 'winter5', tipo_tarifa: 'no_cancelable', conMascota: true });
		// 700 − 10 % = 630; − 5 % = 598.50; + 70 for the pet
		expect(r).toMatchObject({ precio_total: '668.50', codigo_descuento: 'WINTER5', descuento_codigo: '31.50' });
	});

	it('shows the same breakdown on the private page', async () => {
		const r = await reservar({ codigoDescuento: 'WINTER5', tipo_tarifa: 'no_cancelable', conMascota: true });
		const { json } = await pedir('GET', `/api/reservas/token/${r.token_acceso}`);
		expect(json.desglose).toMatchObject({ alojamiento: 700, descuento: 70, descuentoCodigo: 31.5, mascota: 70, total: 668.5 });
	});

	it('is refused, with the reason, when the code does not apply', async () => {
		expect(await intentar({ codigoDescuento: 'OTHER' })).toMatchObject({ estado: 422, json: { motivo: 'NO_EXISTE' } });
		await pool.query(`UPDATE codigos_descuento SET min_noches = 10`);
		expect(await intentar()).toMatchObject({ estado: 422, json: { motivo: 'MIN_NOCHES' } });
		await pool.query(`UPDATE codigos_descuento SET min_noches = NULL, valido_cancelable = 0`);
		expect(await intentar()).toMatchObject({ estado: 422, json: { motivo: 'CANCELABLE' } });
		expect(await filas(`SELECT 1 FROM reservas`)).toHaveLength(0);
	});

	it('cannot be free', async () => {
		await pool.query(`UPDATE codigos_descuento SET valor = 100`);
		expect(await intentar()).toMatchObject({ estado: 422, json: { motivo: 'IMPORTE' } });
		expect(stripe.crearSesion).not.toHaveBeenCalled();
	});

	it('is for one guest only when two want the last use at the same time', async () => {
		await pool.query(`UPDATE codigos_descuento SET max_usos = 1`);
		// The first guest is halfway: the code is locked and their booking is not saved yet
		const otro = await pool.getConnection();
		let segundo;
		try {
			await otro.beginTransaction();
			await otro.query(`SELECT * FROM codigos_descuento FOR UPDATE`);
			await otro.query(`INSERT INTO reservas (fecha_inicio, fecha_fin, n_personas, precio_total, id_codigo)
				SELECT ?, ?, 2, 665, id_codigo FROM codigos_descuento`, [enDias(50), enDias(57)]);
			segundo = intentar();
			await new Promise(r => setTimeout(r, 500)); // time enough to book if nothing made it wait
		} finally {
			await otro.commit();
			otro.release();
		}
		expect(await segundo).toMatchObject({ estado: 422, json: { motivo: 'AGOTADO' } });
	});

	it('gives the use back when it is cancelled', async () => {
		await pool.query(`UPDATE codigos_descuento SET max_usos = 1`);
		const r = await reservarYPagar({ codigoDescuento: 'WINTER5' });
		const otra = { fechaInicio: enDias(50), fechaFin: enDias(57) };
		expect((await intentar(otra)).json.motivo).toBe('AGOTADO');
		await pedir('POST', `/api/reservas/token/${r.token_acceso}/cancelar`);
		expect((await intentar(otra)).estado).toBe(200);
	});
});

describe('checking a code in the form', () => {
	it('says what it is worth', async () => {
		await crear({ tipo: 'fijo', valor: 25 });
		expect(await validar(' winter5 ')).toMatchObject({ estado: 200, json: { codigo: 'WINTER5', tipo: 'fijo', valor: 25 } });
	});

	it('does not tell a switched-off code from one that does not exist', async () => {
		await crear({ activo: false });
		const [apagado, inventado] = [await validar('WINTER5'), await validar('INVENTED')];
		expect(apagado).toEqual(inventado);
	});

	it('stops someone trying words one after another', async () => {
		const ip = { 'x-forwarded-for': '203.0.113.9' };
		for (let i = 0; i < 15; i++) expect((await validar(`WORD${i}`, ip)).estado).toBe(422);
		expect((await validar('WORD15', ip)).estado).toBe(429);
	});
});

describe('managing the codes', () => {
	it('is only for the administrator', async () => {
		expect((await pedir('POST', '/api/codigos', { codigo: 'FREE100', valor: 100 })).estado).toBe(401);
		expect((await pedir('GET', '/api/codigos')).estado).toBe(401);
	});

	it.each([
		{ codigo: 'A' }, { valor: 0 }, { valor: 101 }, { valido_desde: '2027-02-01', valido_hasta: '2027-01-01' },
	])('refuses %j', async cambios => {
		expect((await crear(cambios)).estado).toBe(400);
	});

	it('keeps a used code: it can be switched off, not deleted', async () => {
		await crear();
		await reservar({ codigoDescuento: 'WINTER5' });
		const { id_codigo } = await fila(`SELECT id_codigo FROM codigos_descuento`);
		expect((await pedirAdmin('DELETE', `/api/codigos/${id_codigo}`)).estado).toBe(409);
		expect(await filas(`SELECT 1 FROM codigos_descuento`)).toHaveLength(1);
	});
});
