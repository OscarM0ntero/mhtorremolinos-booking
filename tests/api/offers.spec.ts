import { describe, expect, it } from 'vitest';
import { caducarOfertas } from '../../src/api/ofertas.routes.js';
import { dias, enDias, estados, fila, leerReserva, pagar, pedir, pedirAdmin, pool, stripe } from '../support/harness.js';

const [inicio, fin] = [enDias(50), enDias(115)]; // 65 nights: more than the form allows

const crear = (cambios = {}) => pedirAdmin('POST', '/api/ofertas', {
	fecha_inicio: inicio, fecha_fin: fin, precio_total: 2400, mascota_permitida: true, precio_mascota: 40,
	tipo_tarifa: 'cancelable', idioma: 'no', dias_validez: 3, ...cambios,
});
const crearYLeer = async () => fila(`SELECT * FROM ofertas WHERE id_oferta = ?`, [(await crear()).json.id_oferta]);
const aceptar = (token: string, cambios = {}) => pedir('POST', `/api/ofertas/publica/${token}/reservar`, {
	aceptaCondiciones: true, nombre: 'Kari', apellidos: 'Nordmann', email: 'kari@example.test', prefijo: '+47',
	telefono: '40000000', huespedes: 2, ...cambios,
});
const caducada = () => pool.query(`UPDATE ofertas SET caduca = NOW() - INTERVAL 1 MINUTE`);

describe('a custom offer', () => {
	it('holds its days while it waits', async () => {
		expect((await crear()).estado).toBe(201);
		expect(await estados(inicio, fin)).toEqual(['cerrada']);
		expect((await crear({ fecha_inicio: enDias(110), fecha_fin: enDias(120) })).estado).toBe(409);
	});

	it('is paid at its own price and takes the days', async () => {
		const oferta = await crearYLeer();
		expect((await aceptar(oferta.token, { conMascota: true })).estado).toBe(200);
		const reserva = await fila(`SELECT * FROM reservas WHERE id_oferta = ?`, [oferta.id_oferta]);
		expect(reserva).toMatchObject({ precio_total: '2440.00', importe_mascota: '40.00', iva_pct: '0.00' });
		await pagar();
		expect((await leerReserva(reserva.id_reserva)).estado_reserva).toBe('Confirmada');
		expect(await estados(inicio, fin)).toEqual(['reservada']);
		expect(await fila(`SELECT estado, id_reserva FROM ofertas`)).toEqual({ estado: 'pagada', id_reserva: reserva.id_reserva });
		expect((await aceptar(oferta.token)).estado).toBe(409);
	});

	it('shows the guest the cancellation deadline that will apply to the booking', async () => {
		const { token } = await crearYLeer();
		const { json } = await pedir('GET', `/api/ofertas/publica/${token}`);
		expect(json).toMatchObject({ noches: 65, precio_total: 2400, fecha_limite_cancelacion: enDias(20) });
	});

	it('gives its days back when it expires', async () => {
		const { token } = await crearYLeer();
		await caducarOfertas();
		expect(await estados(inicio, fin)).toEqual(['cerrada']);
		await caducada();
		expect((await aceptar(token)).estado).toBe(409);
		await caducarOfertas();
		expect(await estados(inicio, fin)).toEqual(['disponible']);
	});

	it('does not expire under a guest who is paying', async () => {
		const { token } = await crearYLeer();
		await aceptar(token);
		await caducada();
		await caducarOfertas();
		await pagar();
		expect((await fila(`SELECT estado FROM ofertas`)).estado).toBe('pagada');
		expect(stripe.devolver).not.toHaveBeenCalled();
	});

	it('refunds a payment that arrives after it was withdrawn', async () => {
		const { token, id_oferta } = await crearYLeer();
		await aceptar(token);
		expect((await pedirAdmin('POST', `/api/ofertas/${id_oferta}/anular`)).estado).toBe(200);
		expect(stripe.caducarSesion).toHaveBeenCalledOnce();
		await pagar();
		expect(stripe.devolver).toHaveBeenCalledOnce();
		expect(await estados(inicio, fin)).toEqual(['disponible']);
	});

	it('does not give back the days that a channel sold meanwhile', async () => {
		const { token, id_oferta } = await crearYLeer();
		await dias(enDias(60), enDias(62), { estado: 'booking', fuente: 'booking' });
		expect((await aceptar(token)).estado).toBe(409);
		await pedirAdmin('POST', `/api/ofertas/${id_oferta}/anular`);
		expect(await estados(enDias(60), enDias(62))).toEqual(['booking']);
	});

	it('can only be created by the administrator', async () => {
		expect((await pedir('POST', '/api/ofertas', {})).estado).toBe(401);
	});
});
