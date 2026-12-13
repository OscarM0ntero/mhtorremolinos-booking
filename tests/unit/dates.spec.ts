import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hoyLocal, inicioReservable, primerDiaReservable, sumarDias } from '../../src/api/utils/fechas.js';

describe('calendar dates', () => {
	beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
	afterEach(() => { vi.useRealTimers(); });

	it('takes "today" from Spain, not from UTC', () => {
		vi.setSystemTime(new Date('2027-07-09T22:30:00Z')); // 00:30 on the 10th in Torremolinos
		expect(hoyLocal()).toBe('2027-07-10');
		vi.setSystemTime(new Date('2027-01-09T22:30:00Z')); // 23:30 on the 9th: one hour less in winter
		expect(hoyLocal()).toBe('2027-01-09');
	});

	it('takes bookings from tomorrow on', () => {
		vi.setSystemTime(new Date('2027-05-31T10:00:00Z'));
		expect(primerDiaReservable()).toBe('2027-06-01');
		expect(inicioReservable('2027-05-31')).toBe(false);
		expect(inicioReservable('2027-06-01')).toBe(true);
	});

	it.each(['', 'tomorrow', '2027-6-1', '01-06-2027', "2027-06-01' OR 1=1"])('refuses "%s" as a check-in date', fecha => {
		vi.setSystemTime(new Date('2027-05-31T10:00:00Z'));
		expect(inicioReservable(fecha)).toBe(false);
	});

	it.each([
		['2027-12-31', 1, '2028-01-01'],
		['2028-02-28', 1, '2028-02-29'],
		['2027-03-01', -1, '2027-02-28'],
		['2027-03-27', 2, '2027-03-29'], // the clocks go forward on the 28th
		['2027-10-30', 2, '2027-11-01'], // and back on the 31st
	])('%s plus %i day(s) is %s', (fecha, dias, resultado) => {
		expect(sumarDias(fecha, dias)).toBe(resultado);
	});
});
