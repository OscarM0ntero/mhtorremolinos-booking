// Discount codes: the rules a code must meet and what it takes off. Used when a booking is
// created and by the form's "apply" button, so both always agree.

export type MotivoCodigo = 'NO_EXISTE' | 'CADUCADO' | 'FECHAS' | 'MIN_NOCHES' | 'AGOTADO' | 'CANCELABLE' | 'IMPORTE';

export interface CodigoDescuento {
    id_codigo: number;
    codigo: string;
    campana: string | null;
    tipo: 'porcentaje' | 'fijo';
    valor: number;
    valido_desde: string | null;
    valido_hasta: string | null;
    estancia_desde: string | null;
    estancia_hasta: string | null;
    min_noches: number | null;
    max_usos: number | null;
    valido_cancelable: number;
    activo: number;
}

// Dates as YYYY-MM-DD strings, so they compare as text and do not shift with time zones
export const COLUMNAS_CODIGO = `id_codigo, codigo, campana, tipo, valor,
    DATE_FORMAT(valido_desde, '%Y-%m-%d') AS valido_desde, DATE_FORMAT(valido_hasta, '%Y-%m-%d') AS valido_hasta,
    DATE_FORMAT(estancia_desde, '%Y-%m-%d') AS estancia_desde, DATE_FORMAT(estancia_hasta, '%Y-%m-%d') AS estancia_hasta,
    min_noches, max_usos, valido_cancelable, activo`;

/** Upper case without spaces; null if it cannot be a code at all. */
export function normalizarCodigo(texto: unknown): string | null {
    const codigo = String(texto ?? '').trim().toUpperCase();
    return /^[A-Z0-9-]{3,30}$/.test(codigo) ? codigo : null;
}

/** Today in Spain as YYYY-MM-DD: the validity dates of a code are Spanish calendar days. */
export function hoyEspana(): string {
    return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
}

function sumarDias(fecha: string, dias: number): string {
    const d = new Date(`${fecha}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
}

/**
 * Whether a code can be used for a stay. Returns the reason when it cannot.
 * `usos` is the number of bookings that already use it (cancelled ones not counted).
 * Every code works with the non-refundable rate; the flexible one only takes codes marked for it.
 * Without `tarifa` (the form's "apply" button) the rate is not checked: the form applies the code
 * to the rate the guest picks, and the booking checks it again with the rate.
 */
export function comprobarCodigo(
    c: CodigoDescuento,
    estancia: { inicio: string; fin: string; noches: number; tarifa?: 'cancelable' | 'no_cancelable' },
    usos: number
): MotivoCodigo | null {
    if (!c.activo) return 'NO_EXISTE';
    const hoy = hoyEspana();
    if ((c.valido_desde && hoy < c.valido_desde) || (c.valido_hasta && hoy > c.valido_hasta)) return 'CADUCADO';
    // The nights run from the check-in to the day before the check-out
    const ultimaNoche = sumarDias(estancia.fin, -1);
    if ((c.estancia_desde && estancia.inicio < c.estancia_desde) || (c.estancia_hasta && ultimaNoche > c.estancia_hasta)) return 'FECHAS';
    if (c.min_noches && estancia.noches < c.min_noches) return 'MIN_NOCHES';
    if (c.max_usos !== null && c.max_usos !== undefined && usos >= c.max_usos) return 'AGOTADO';
    if (estancia.tarifa === 'cancelable' && !c.valido_cancelable) return 'CANCELABLE';
    return null;
}

/**
 * Euros a code takes off. `base` is the accommodation after the non-refundable discount, if any;
 * the pet supplement is never part of it.
 */
export function importeDescuentoCodigo(c: Pick<CodigoDescuento, 'tipo' | 'valor'>, base: number): number {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const valor = Number(c.valor) || 0;
    if (base <= 0 || valor <= 0) return 0;
    return c.tipo === 'fijo' ? round2(Math.min(valor, base)) : round2(base * Math.min(valor, 100) / 100);
}
