// Calendar dates as the business sees them.
//
// "Today" is the date in Torremolinos, whatever time zone the server or the database runs in.
// Every rule that depends on today's date (which days can be booked, which days are closed,
// which bookings are over) takes it from here, so there is a single source of truth.
// Dates travel as 'YYYY-MM-DD' strings, the same format used in SQL queries.

const ZONA_HORARIA = 'Europe/Madrid';

// How many days ahead the first bookable check-in is. 1 = from tomorrow: today cannot be
// booked, because the apartment has to be prepared and the guest's arrival arranged.
// 0 would allow same-day bookings.
const DIAS_ANTELACION_MINIMA = 1;

const formatoFecha = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

// Today's date in the business time zone ('YYYY-MM-DD')
export function hoyLocal(): string {
    return formatoFecha.format(new Date());
}

// Adds (or subtracts) whole days to a 'YYYY-MM-DD' date. Done in UTC so DST changes never shift it.
export function sumarDias(fecha: string, dias: number): string {
    const [y, m, d] = fecha.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

// First check-in date a guest can book ('YYYY-MM-DD'). Earlier days are closed.
export function primerDiaReservable(): string {
    return sumarDias(hoyLocal(), DIAS_ANTELACION_MINIMA);
}

// Whether a stay starting on this date ('YYYY-MM-DD') can still be booked by a guest
export function inicioReservable(fechaInicio: string): boolean {
    return /^\d{4}-\d{2}-\d{2}$/.test(fechaInicio) && fechaInicio >= primerDiaReservable();
}
