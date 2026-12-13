import { describe, expect, it } from 'vitest';
import {
	calcularComision, codigoVisible, desglosePrecio, fechaLimiteCancelacion, generarCodigoReserva, ivaIncluido,
	ivaParaEstancia, nochesReserva,
} from '../../src/api/utils/correosReserva.js';

const reserva = (cambios = {}) => ({
	fecha_inicio: '2027-02-10', fecha_fin: '2027-02-17', precio_total: 700, precio_mascota_noche: 10, mascota: 0,
	importe_mascota: null, descuento_aplicado: 0, descuento_codigo: null, codigo_descuento: null, iva_pct: 10, ...cambios,
});

describe('price breakdown', () => {
	it('is just the accommodation without extras', () => {
		expect(desglosePrecio(reserva())).toMatchObject({ noches: 7, alojamiento: 700, descuento: 0, mascota: 0, total: 700 });
	});

	it('undoes the discounts in the order they were applied', () => {
		// 700 €, less 10 % non-refundable (70), less a 5 % code on the 630 left (31.50), plus the pet (7 × 10)
		const d = desglosePrecio(reserva({
			precio_total: 668.5, mascota: 1, descuento_aplicado: 10, descuento_codigo: 31.5, codigo_descuento: 'WINTER5',
		}));
		expect(d).toMatchObject({ alojamiento: 700, descuento: 70, descuentoCodigo: 31.5, codigoDescuento: 'WINTER5', mascota: 70 });
	});

	it('always adds up to the total, to the cent', () => {
		for (let total = 80.07; total < 2500; total += 37.13) {
			for (const pct of [0, 7.5, 10, 15]) {
				for (const codigo of [0, 12.34]) {
					const precio = Math.round(total * 100) / 100;
					const d = desglosePrecio(reserva({ precio_total: precio, mascota: 1, descuento_aplicado: pct, descuento_codigo: codigo }));
					expect(d.alojamiento - d.descuento - d.descuentoCodigo + d.mascota).toBeCloseTo(precio, 6);
				}
			}
		}
	});

	it('uses the fixed pet price of a custom offer instead of the nightly one', () => {
		expect(desglosePrecio(reserva({ precio_total: 740, mascota: 1, importe_mascota: '40.00' }))).toMatchObject({ mascota: 40, alojamiento: 700 });
		// An offer may include the pet for free
		expect(desglosePrecio(reserva({ mascota: 1, importe_mascota: 0 }))).toMatchObject({ mascota: 0, alojamiento: 700 });
	});

	it('counts nights across the change of the clocks', () => {
		expect(nochesReserva({ fecha_inicio: '2027-03-25', fecha_fin: '2027-04-01' })).toBe(7);
		expect(nochesReserva({ fecha_inicio: '2027-10-28', fecha_fin: '2027-11-04' })).toBe(7);
	});
});

describe('VAT', () => {
	it('is 10 % up to 30 nights and exempt beyond', () => {
		expect(ivaParaEstancia(1, 10)).toBe(10);
		expect(ivaParaEstancia(30, 10)).toBe(10);
		expect(ivaParaEstancia(31, 10)).toBe(0);
	});
	it('is taken out of the final price, never added to it', () => {
		expect(ivaIncluido({ iva_pct: 10, precio_total: 459 })).toEqual({ pct: 10, importe: 41.73 });
		expect(ivaIncluido({ iva_pct: '10.00', precio_total: '110.00' })).toEqual({ pct: 10, importe: 10 });
		expect(ivaIncluido({ iva_pct: 0, precio_total: 3000 })).toEqual({ pct: 0, importe: 0 });
	});
	it('says nothing about bookings made before the rate was stored', () => {
		expect(ivaIncluido({ iva_pct: null, precio_total: 459 })).toBeNull();
	});
});

describe('cancellation', () => {
	it.each([
		[500, '2.00', 10],
		[459.99, 2, 9.2],
		[500, 0, 0],
		[500, null, 0],
		[500, -5, 0],
	])('withholds the fee of %d € at %s %%: %d €', (importe, pct, comision) => {
		expect(calcularComision(importe, pct)).toBe(comision);
	});

	it.each([
		['2027-07-31', 30, '2027-7-1'],
		['2027-03-31', 30, '2027-3-1'],
		['2028-03-30', 30, '2028-2-29'],
		['2027-04-10', 14, '2027-3-27'], // the clocks change in between
		['2027-07-31', 0, '2027-7-31'],
	])('for a check-in on %s with %i days of notice, the last day is %s', (inicio, dias, limite) => {
		const d = fechaLimiteCancelacion(inicio, dias);
		expect(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`).toBe(limite);
	});
});

describe('booking code', () => {
	it('has six characters that cannot be confused with each other', () => {
		for (let i = 0; i < 500; i++) expect(generarCodigoReserva()).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
	});
	it('is shown with the prefix, or not at all', () => {
		expect(codigoVisible({ codigo: '7K3P9Q' })).toBe('MH-7K3P9Q');
		expect(codigoVisible({ codigo: null })).toBe('');
	});
});
