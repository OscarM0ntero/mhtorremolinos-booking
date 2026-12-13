import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CodigoDescuento, comprobarCodigo, importeDescuentoCodigo, normalizarCodigo } from '../../src/api/utils/codigosDescuento.js';

const codigo = (cambios: Partial<CodigoDescuento> = {}): CodigoDescuento => ({
	id_codigo: 1, codigo: 'WINTER10', campana: null, tipo: 'porcentaje', valor: 10,
	valido_desde: null, valido_hasta: null, estancia_desde: null, estancia_hasta: null,
	min_noches: null, max_usos: null, valido_cancelable: 1, activo: 1, ...cambios,
});
const estancia = { inicio: '2027-02-10', fin: '2027-02-17', noches: 7, tarifa: 'no_cancelable' as const };

describe('what the guest types', () => {
	it('ignores case and surrounding spaces', () => {
		expect(normalizarCodigo('  winter10 ')).toBe('WINTER10');
	});
	it.each([null, undefined, '', 'AB', 'A'.repeat(31), 'WIN TER', 'WINTER%', "X' OR '1"])('refuses %j', texto => {
		expect(normalizarCodigo(texto)).toBeNull();
	});
});

describe('whether a code applies', () => {
	beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T12:00:00Z') }); });
	afterEach(() => { vi.useRealTimers(); });

	it('applies when it has no limits', () => {
		expect(comprobarCodigo(codigo(), estancia, 0)).toBeNull();
	});
	it('does not exist for the guest once it is switched off', () => {
		expect(comprobarCodigo(codigo({ activo: 0 }), estancia, 0)).toBe('NO_EXISTE');
	});
	it('can be used on its first and last day, not outside them', () => {
		expect(comprobarCodigo(codigo({ valido_desde: '2027-01-15', valido_hasta: '2027-01-15' }), estancia, 0)).toBeNull();
		expect(comprobarCodigo(codigo({ valido_desde: '2027-01-16' }), estancia, 0)).toBe('CADUCADO');
		expect(comprobarCodigo(codigo({ valido_hasta: '2027-01-14' }), estancia, 0)).toBe('CADUCADO');
	});
	it('counts the nights of the stay, not the check-out day', () => {
		// The last night of 10-17 February is the 16th
		expect(comprobarCodigo(codigo({ estancia_hasta: '2027-02-16' }), estancia, 0)).toBeNull();
		expect(comprobarCodigo(codigo({ estancia_hasta: '2027-02-15' }), estancia, 0)).toBe('FECHAS');
		expect(comprobarCodigo(codigo({ estancia_desde: '2027-02-10' }), estancia, 0)).toBeNull();
		expect(comprobarCodigo(codigo({ estancia_desde: '2027-02-11' }), estancia, 0)).toBe('FECHAS');
	});
	it('asks for its minimum number of nights', () => {
		expect(comprobarCodigo(codigo({ min_noches: 7 }), estancia, 0)).toBeNull();
		expect(comprobarCodigo(codigo({ min_noches: 8 }), estancia, 0)).toBe('MIN_NOCHES');
	});
	it('runs out when its uses are spent', () => {
		expect(comprobarCodigo(codigo({ max_usos: 3 }), estancia, 2)).toBeNull();
		expect(comprobarCodigo(codigo({ max_usos: 3 }), estancia, 3)).toBe('AGOTADO');
	});
	it('works with the flexible rate only if it is marked for it', () => {
		const flexible = { ...estancia, tarifa: 'cancelable' as const };
		expect(comprobarCodigo(codigo({ valido_cancelable: 1 }), flexible, 0)).toBeNull();
		expect(comprobarCodigo(codigo({ valido_cancelable: 0 }), flexible, 0)).toBe('CANCELABLE');
		expect(comprobarCodigo(codigo({ valido_cancelable: 0 }), estancia, 0)).toBeNull();
	});
});

describe('what a code takes off', () => {
	it.each([
		['porcentaje', 10, 459, 45.9],
		['porcentaje', 5, 459.5, 22.98], // 22.975, rounded to the cent
		['porcentaje', 100, 300, 300],
		['porcentaje', 150, 300, 300],
		['fijo', 25, 300, 25],
		['fijo', 500, 300, 300], // never more than the accommodation
		['fijo', 25, 0, 0],
		['porcentaje', -10, 300, 0],
	] as const)('%s %d on %d € is %d €', (tipo, valor, base, resultado) => {
		expect(importeDescuentoCodigo({ tipo, valor }, base)).toBe(resultado);
	});
});
