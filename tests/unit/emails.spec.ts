import { describe, expect, it } from 'vitest';
import { calendarioReserva, correoCancelacion, correoConfirmacion } from '../../src/api/utils/correosReserva.js';
import { textoPlano } from '../../src/api/utils/emailTemplate.js';
import { urlSitio } from '../../src/api/utils/urlSitio.js';

const horas = { entrada: '16:00', salida: '11:00' };
const reserva = (cambios = {}) => ({
	id_reserva: 7, codigo: '7K3P9Q', cliente_nombre: 'Kari', cliente_apellidos: 'Nordmann', cliente_email: 'kari@example.test',
	cliente_idioma: 'es', fecha_inicio: '2027-02-10', fecha_fin: '2027-02-17', n_personas: 4, bebe: 0, mascota: 0,
	precio_total: '1234.50', importe_pagado: '1234.50', precio_mascota_noche: '10.00', descuento_aplicado: '0.00',
	iva_pct: '10.00', tipo_tarifa: 'cancelable', dias_cancelacion: 30, comision_cancelacion_pct: '2.00',
	token_acceso: 'a'.repeat(64), ...cambios,
});
// Amounts use no-break spaces; plain ones make the expectations readable
const texto = (html: string) => textoPlano(html).replace(/[  ]/g, ' ');

describe('confirmation email', () => {
	it('has the code, the dates, the amount paid and the private link', () => {
		const c = correoConfirmacion(reserva(), horas);
		expect(c.asunto).toContain('MH-7K3P9Q');
		const t = texto(c.html);
		expect(t).toContain('miércoles, 10 de febrero de 2027');
		expect(t).toContain('miércoles, 17 de febrero de 2027');
		expect(t).toContain('1234,50 €');
		expect(t).toContain(`https://example.test/booking/${'a'.repeat(64)}`);
	});

	it.each([
		['en', '€1,234.50', '/en/booking/'],
		['de', '1.234,50 €', '/de/booking/'],
		['no', '1 234,50 €', '/no/booking/'],
	])('is written for a guest in "%s"', (idioma, importe, ruta) => {
		const t = texto(correoConfirmacion(reserva({ cliente_idioma: idioma }), horas).html);
		expect(t).toContain(importe);
		expect(t).toContain(ruta);
	});

	it('shows what a guest types as text, never as markup', () => {
		const { html } = correoConfirmacion(reserva({
			cliente_nombre: '<img src=x onerror=alert(1)>', nota_adicional: '<a href="https://evil.test">click</a>',
		}), horas);
		expect(html).not.toContain('<img src=x');
		expect(html).not.toContain('href="https://evil.test"');
	});

	it('attaches the stay as a valid calendar file', () => {
		const lineas = calendarioReserva(reserva(), horas).split('\r\n');
		expect(lineas[0]).toBe('BEGIN:VCALENDAR');
		expect(lineas.filter(l => l).at(-1)).toBe('END:VCALENDAR');
		expect(lineas.find(l => l.startsWith('DTSTART'))).toContain('20270210');
		expect(lineas.find(l => l.startsWith('DTEND'))).toContain('20270218'); // exclusive: the check-out day is shown too
		for (const l of lineas) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
	});
});

describe('cancellation email', () => {
	it('says what was withheld and what goes back', () => {
		const t = texto(correoCancelacion(reserva(), { pagado: 1234.5, comision: 24.69, devuelto: 1209.81 }).html);
		expect(t).toContain('24,69 €');
		expect(t).toContain('1209,81 €');
	});
	it('does not mention a fee when the owner cancels', () => {
		const t = texto(correoCancelacion(reserva(), { pagado: 1234.5, comision: 0, devuelto: 1234.5 }, true).html);
		expect(t).toContain('1234,50 €');
		expect(t).not.toContain('−');
	});
});

describe('links to the site', () => {
	it('keep the language of the guest, with Spanish at the root', () => {
		expect(urlSitio('https://example.test/', '/book', 'es')).toBe('https://example.test/book');
		expect(urlSitio('https://example.test', '/book?pago=ok', 'de')).toBe('https://example.test/de/book?pago=ok');
		expect(urlSitio('https://example.test', '/book', 'xx')).toBe('https://example.test/book');
	});
});
