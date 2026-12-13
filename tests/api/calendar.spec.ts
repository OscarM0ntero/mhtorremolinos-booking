import { describe, expect, it } from 'vitest';
import { asegurarCalendario, mantenerCalendario } from '../../src/api/utils/calendario.js';
import { dias, enDias, estados, fila, filas, leerReserva, pedir, pool, reservar, reservarYPagar } from '../support/harness.js';

/** The blocks that Booking.com and Airbnb read, as [first day, day it is free again]. */
async function bloques(): Promise<string[][]> {
	const { texto } = await pedir('GET', '/api/ical/export');
	return [...texto.matchAll(/DTSTART;VALUE=DATE:(\d+)\r\nDTEND;VALUE=DATE:(\d+)/g)].map(m => [m[1], m[2]]);
}
const compacto = (fecha: string) => fecha.replace(/-/g, '');

describe('the calendar that Booking.com and Airbnb read', () => {
	it('blocks the paid bookings and the days closed by hand, nothing else', async () => {
		await reservarYPagar();
		await reservar({ fechaInicio: enDias(60), fechaFin: enDias(67) }); // not paid
		await dias(enDias(20), enDias(23), { estado: 'cerrada' });
		expect(await bloques()).toEqual([
			[compacto(enDias(90)), compacto(enDias(97))],
			[compacto(enDias(20)), compacto(enDias(23))],
		]);
	});

	it('does not give away the guest or the private link', async () => {
		const r = await reservarYPagar();
		const { texto } = await pedir('GET', '/api/ical/export');
		expect(texto).not.toContain('Kari');
		expect(texto).not.toContain(r.token_acceso);
	});

	// In 2040 the clocks go forward on 25 March and back on 28 October
	it.each([
		['ends on the day the clocks go forward', '2040-03-20', '2040-03-26'],
		['goes over the day the clocks go forward', '2040-03-20', '2040-03-31'],
		['goes over the day the clocks go back', '2040-10-20', '2040-11-05'],
	])('keeps a closed period whole when it %s', async (_caso, desde, hasta) => {
		const cerrados: any[] = [];
		for (let t = Date.parse(desde); t < Date.parse(hasta); t += 86400000) {
			cerrados.push([new Date(t).toISOString().slice(0, 10), 100, 'cerrada', 'local']);
		}
		await pool.query(`INSERT INTO disponibilidad (fecha, precio, estado, fuente) VALUES ?`, [cerrados]);
		expect(await bloques()).toEqual([[compacto(desde), compacto(hasta)]]);
	});
});

describe('daily upkeep', () => {
	it('closes the days that can no longer be booked', async () => {
		await mantenerCalendario();
		expect(await estados(enDias(0), enDias(1))).toEqual(['cerrada']);
		expect(await estados(enDias(1), enDias(150))).toEqual(['disponible']);
	});

	it('finishes the stays whose check-out has arrived', async () => {
		const { id_reserva } = await reservarYPagar();
		await pool.query(`UPDATE reservas SET fecha_inicio = ?, fecha_fin = ?`, [enDias(-6), enDias(1)]);
		await mantenerCalendario();
		expect((await leerReserva(id_reserva)).estado_reserva).toBe('Confirmada');
		await pool.query(`UPDATE reservas SET fecha_inicio = ?, fecha_fin = ?`, [enDias(-7), enDias(0)]);
		await mantenerCalendario();
		expect((await leerReserva(id_reserva)).estado_reserva).toBe('Finalizada');
	});

	it('fills the gaps of the next 12 months with closed days', async () => {
		await pool.query(`DELETE FROM disponibilidad WHERE fecha IN (?, ?)`, [enDias(10), enDias(40)]);
		await asegurarCalendario();
		expect(await estados(enDias(10), enDias(11))).toEqual(['cerrada']);
		const { n } = await fila(`SELECT COUNT(*) AS n FROM disponibilidad WHERE fecha BETWEEN ? AND ?`, [enDias(0), enDias(360)]);
		expect(n).toBe(361);
	});
});

describe('what the website shows', () => {
	it('never offers today, even before the daily upkeep has run', async () => {
		const { json } = await pedir('GET', `/api/disponibilidad?mes=${enDias(0).slice(0, 7)}`);
		expect(json.find((d: any) => d.fecha === enDias(0)).estado).toBe('cerrada');
	});

	it('gives the lowest price of the days that can be booked', async () => {
		await dias(enDias(0), enDias(1), { precio: 10 });
		await dias(enDias(5), enDias(6), { precio: 20, estado: 'reservada' });
		await dias(enDias(8), enDias(9), { precio: 80 });
		expect((await pedir('GET', '/api/disponibilidad/precio-minimo')).json.precio_minimo).toBe('80.00');
	});

	it('can only be changed by the administrator', async () => {
		const r = await pedir('POST', '/api/disponibilidad/actualizar', { fechas: [enDias(5)], estado: 'disponible', precio: 1 });
		expect(r.estado).toBe(401);
		expect(await filas(`SELECT 1 FROM disponibilidad WHERE precio = 1`)).toHaveLength(0);
	});
});
