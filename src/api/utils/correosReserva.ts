// Emails about a booking, built in one place.
//
// The confirmation was written out three times (Stripe webhook, manual confirmation from the panel,
// "resend the details") and the cancellation twice, and the copies had drifted apart: the manual
// confirmation had no times, guests or amount, and some refund amounts came out as "370.68" with no
// euro sign. Every guest email about a booking is built here now, from the booking row.
import crypto from 'node:crypto';
import { plantillaEmail, filaEmail, importeEmail, porcentajeEmail, escaparHtml, fechaLarga, fechaCorta } from './emailTemplate.js';
import { textosEmail } from './emailTextos.js';
import { urlSitio } from './urlSitio.js';

export const ADMIN_EMAILS = ['info@mhtorremolinos.com', 'mhtorremolinos@gmail.com'];

const DIRECCION = 'Calle Loma de los Riscos 117, 29620 Torremolinos, Málaga';
const URL_MAPA = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(DIRECCION);
const VERDE = '#3F4B3A';

function baseUrl(): string {
    return process.env['BASE_URL'] || 'https://www.mhtorremolinos.com';
}

// ---- Booking code ----------------------------------------------------------------------------

// Alphabet without 0/O and 1/I, so the code can be read out or typed without mistakes
const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generarCodigoReserva(): string {
    const bytes = crypto.randomBytes(6);
    return Array.from(bytes, b => ALFABETO[b % ALFABETO.length]).join('');
}

// Code as the guest sees it. Bookings always have one after migration 018; the fallback only
// covers a row written by the previous release in the minutes around a deploy.
export function codigoVisible(r: { codigo?: string | null }): string {
    return r.codigo ? `MH-${r.codigo}` : '';
}

// ---- Calculations shared with the routes ------------------------------------------------------

// Cancellation fees withheld on cancellation. Stripe does not return its fee when a charge
// is refunded, so without this the owner would lose all of it on every cancellation.
export function calcularComision(importe: number, pct: any): number {
    const porcentaje = Number(pct) || 0;
    if (porcentaje <= 0) return 0;
    return Math.round(importe * porcentaje) / 100;
}

// Last day (inclusive) on which the booking can be cancelled: check-in date minus the notice days.
// It is compared by calendar date, not by fractional hours, because this date is shown to the
// guest: the limit they see must be exactly the one applied.
export function fechaLimiteCancelacion(fechaInicio: string | Date, diasCancelacion: any): Date {
    const d = typeof fechaInicio === 'string' ? new Date(fechaInicio) : fechaInicio;
    const limite = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    limite.setDate(limite.getDate() - (Number(diasCancelacion) || 0));
    return limite;
}

export function nochesReserva(r: any): number {
    const a = new Date(r.fecha_inicio);
    const b = new Date(r.fecha_fin);
    const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((ub - ua) / 86400000);
}

// Breakdown of the price from what the booking stores: the total, the pet fee per night and the
// non-refundable discount percentage. The accommodation is what remains; with a discount, the
// amount before it. If the dates were changed from the panel the total is not recalculated, so
// this follows the stored total and the parts always add up to it.
export function desglosePrecio(r: any) {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const noches = nochesReserva(r);
    const total = Number(r.precio_total) || 0;
    const precioMascota = Number(r.precio_mascota_noche) || 0;
    // A custom offer sets one price for the pet for the whole stay instead of a price per night
    const mascotaFija = r.importe_mascota !== null && r.importe_mascota !== undefined;
    const mascota = r.mascota ? (mascotaFija ? Number(r.importe_mascota) || 0 : round2(noches * precioMascota)) : 0;
    const pct = Number(r.descuento_aplicado) || 0;
    // The discount code came off after the non-refundable discount, so it is added back first
    const descuentoCodigo = Number(r.descuento_codigo) || 0;
    const trasDescuento = round2(total - mascota + descuentoCodigo);
    const alojamiento = pct > 0 && pct < 100 ? round2(trasDescuento / (1 - pct / 100)) : trasDescuento;
    const descuento = round2(alojamiento - trasDescuento);
    return {
        noches, alojamiento, descuentoPct: pct, descuento, mascota, precioMascota, mascotaFija, total, iva: ivaIncluido(r),
        codigoDescuento: descuentoCodigo > 0 ? String(r.codigo_descuento || '') : null, descuentoCodigo
    };
}

/**
 * VAT included in the price of a booking, from the rate copied when it was made. Since 1 December
 * 2026 stays of up to 30 nights pay 10 % (Real Decreto-ley 29/2026); longer ones are still exempt.
 * Null for bookings made before the rate was recorded: nothing is said about VAT for them.
 */
export function ivaIncluido(r: any): { pct: number; importe: number } | null {
    if (r.iva_pct === null || r.iva_pct === undefined) return null;
    const pct = Number(r.iva_pct) || 0;
    const total = Number(r.precio_total) || 0;
    return { pct, importe: pct > 0 ? Math.round((total - total / (1 + pct / 100)) * 100) / 100 : 0 };
}

/** VAT rate for a new booking: the configured one up to 30 nights, exempt beyond. */
export function ivaParaEstancia(noches: number, ivaConfigurado: number): number {
    return noches <= NOCHES_MAX_IVA ? ivaConfigurado : 0;
}

// Longest stay taxed as short-term accommodation (art. 20.Uno.23 LIVA as amended by RDL 29/2026)
export const NOCHES_MAX_IVA = 30;

// ---- Pieces of the emails ------------------------------------------------------------------

const P = `margin:0 0 16px;color:#555;font-size:15px;line-height:1.5;`;

function saludo(t: ReturnType<typeof textosEmail>, nombre: string): string {
    return `<h2 style="margin:0 0 8px;font-family:Georgia,serif;color:${VERDE};font-size:20px;">${t.hola(escaparHtml(nombre))}</h2>`;
}

function boton(url: string, texto: string, nota?: string): string {
    return `<div style="text-align:center;margin:28px 0 8px;">
      <a href="${url}" style="display:inline-block;background:${VERDE};color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-size:15px;">${texto}</a>
      ${nota ? `<p style="margin:10px 0 0;font-size:12px;color:#999;">${nota}</p>` : ''}
    </div>`;
}

function contacto(texto: string): string {
    return `<p style="font-size:14px;color:#555;margin:24px 0 0;">${texto} <a href="mailto:info@mhtorremolinos.com" style="color:${VERDE};">info@mhtorremolinos.com</a>.</p>`;
}

function tabla(filas: string): string {
    return `<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:8px;">${filas}</table>`;
}

function filaTotal(etiqueta: string, valor: string): string {
    return `<tr style="border-top:2px solid ${VERDE};">
        <td style="padding:12px 14px;color:${VERDE};font-weight:700;">${etiqueta}</td>
        <td style="padding:12px 14px;font-weight:700;text-align:right;font-size:17px;">${valor}</td>
    </tr>`;
}

function seccion(titulo: string): string {
    return `<p style="margin:24px 0 8px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#888;">${titulo}</p>`;
}

// Rows with the stay: code, dates with times, nights, guests, baby and pet
function filasEstancia(r: any, t: ReturnType<typeof textosEmail>, horas?: { entrada: string; salida: string }): string {
    const idioma = r.cliente_idioma;
    const codigo = codigoVisible(r);
    const filas: [string, string][] = [];
    if (codigo) filas.push([t.numReserva, codigo]);
    filas.push([t.checkIn, fechaLarga(r.fecha_inicio, idioma) + (horas ? ` · ${t.desdeHora(horas.entrada)}` : '')]);
    filas.push([t.checkOut, fechaLarga(r.fecha_fin, idioma) + (horas ? ` · ${t.antesHora(horas.salida)}` : '')]);
    filas.push([t.noches, String(nochesReserva(r))]);
    filas.push([t.huespedes, String(r.n_personas)]);
    if (r.bebe) filas.push([t.bebeCuna, t.si]);
    if (r.mascota) filas.push([t.mascota, t.si]);
    return filas.map(([e, v], i) => filaEmail(e, v, i % 2 === 0)).join('');
}

function filasPrecio(r: any, t: ReturnType<typeof textosEmail>, etiquetaTotal: string, importeTotal: number): string {
    const idioma = r.cliente_idioma;
    const d = desglosePrecio(r);
    const filas: [string, string][] = [[t.alojamiento(d.noches), importeEmail(d.alojamiento, idioma)]];
    if (d.descuento > 0) filas.push([t.descuentoNoCancelable(porcentajeEmail(d.descuentoPct)), `−${importeEmail(d.descuento, idioma)}`]);
    if (d.codigoDescuento) filas.push([t.codigoDescuento(escaparHtml(d.codigoDescuento)), `−${importeEmail(d.descuentoCodigo, idioma)}`]);
    if (d.mascota > 0) {
        filas.push([d.mascotaFija ? t.mascota : t.suplementoMascota(d.noches, importeEmail(d.precioMascota, idioma)), importeEmail(d.mascota, idioma)]);
    }
    if (d.iva) {
        filas.push(d.iva.pct > 0
            ? [t.ivaIncluido(porcentajeEmail(d.iva.pct)), importeEmail(d.iva.importe, idioma)]
            : [t.ivaExento, importeEmail(0, idioma)]);
    }
    return filas.map(([e, v], i) => filaEmail(e, v, i % 2 === 0)).join('') + filaTotal(etiquetaTotal, importeEmail(importeTotal, idioma));
}

function politica(r: any, t: ReturnType<typeof textosEmail>): string {
    if (r.tipo_tarifa === 'no_cancelable') {
        return `<p style="margin:12px 0 0;font-size:13px;color:#8f0000;">${t.politicaNoCancelable}</p>`;
    }
    const limite = fechaLimiteCancelacion(r.fecha_inicio, r.dias_cancelacion);
    return `<p style="margin:12px 0 0;font-size:13px;color:${VERDE};">${t.politicaCancelable(fechaCorta(limite, r.cliente_idioma), porcentajeEmail(r.comision_cancelacion_pct))}</p>`;
}

function llegada(t: ReturnType<typeof textosEmail>): string {
    return `${seccion(t.direccion)}
      <p style="margin:0 0 6px;color:#333;font-size:15px;">${DIRECCION}</p>
      <p style="margin:0 0 16px;font-size:14px;"><a href="${URL_MAPA}" style="color:${VERDE};">${t.verMapa}</a></p>
      <p style="${P}">${t.llegadaTexto}</p>`;
}

function enlaceReserva(r: any): string {
    return urlSitio(baseUrl(), `/booking/${r.token_acceso}`, r.cliente_idioma);
}

// ---- Calendar file -------------------------------------------------------------------------

function ics(texto: string): string {
    return texto.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function diaIcs(fecha: string | Date, sumar = 0): string {
    const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
    const u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + sumar));
    return u.toISOString().slice(0, 10).replace(/-/g, '');
}

// The stay as an all-day event from check-in to check-out (both days shown), with the times and
// the link to the booking in the description. All-day events need no time-zone data, which some
// calendar apps handle badly.
export function calendarioReserva(r: any, horas: { entrada: string; salida: string }): string {
    const t = textosEmail(r.cliente_idioma);
    const sello = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const descripcion = [
        codigoVisible(r) ? `${t.numReserva}: ${codigoVisible(r)}` : '',
        `${t.checkIn}: ${fechaLarga(r.fecha_inicio, r.cliente_idioma)} · ${t.desdeHora(horas.entrada)}`,
        `${t.checkOut}: ${fechaLarga(r.fecha_fin, r.cliente_idioma)} · ${t.antesHora(horas.salida)}`,
        `${t.verReserva}: ${enlaceReserva(r)}`
    ].filter(Boolean).join('\n');
    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//M&H Torremolinos//Reservas//ES',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        `UID:${r.codigo || r.id_reserva}@mhtorremolinos.com`,
        `DTSTAMP:${sello}`,
        `DTSTART;VALUE=DATE:${diaIcs(r.fecha_inicio)}`,
        `DTEND;VALUE=DATE:${diaIcs(r.fecha_fin, 1)}`,
        `SUMMARY:${ics('M&H Torremolinos')}`,
        `LOCATION:${ics(DIRECCION)}`,
        `DESCRIPTION:${ics(descripcion)}`,
        'END:VEVENT',
        'END:VCALENDAR',
        ''
    ].map(plegarLinea).join('\r\n');
}

// Calendar lines may not be longer than 75 bytes: longer ones continue on the next line after a space
function plegarLinea(linea: string): string {
    const partes: string[] = [];
    let actual = '';
    let bytes = 0;
    for (const c of linea) {
        const n = Buffer.byteLength(c);
        if (bytes + n > (partes.length ? 74 : 75)) {
            partes.push(actual);
            actual = '';
            bytes = 0;
        }
        actual += c;
        bytes += n;
    }
    partes.push(actual);
    return partes.join('\r\n ');
}

// ---- Guest emails --------------------------------------------------------------------------

export interface Correo {
    asunto: string;
    html: string;
    adjuntos?: { filename: string; content: string; contentType: string }[];
}

function conCodigo(asunto: string, r: any): string {
    const codigo = codigoVisible(r);
    return codigo ? `${asunto} · ${codigo}` : asunto;
}

// Booking confirmed (after the payment, from the panel) and "resend the details" from the panel
export function correoConfirmacion(r: any, horas: { entrada: string; salida: string }, reenvio = false): Correo {
    const t = textosEmail(r.cliente_idioma);
    const idioma = r.cliente_idioma;
    const pagado = Number(r.importe_pagado ?? r.precio_total) || 0;
    const cabecera = reenvio
        ? `${saludo(t, r.cliente_nombre)}<p style="${P}">${t.datosIntro}</p>`
        : `<div style="text-align:center;">
             <div style="font-size:44px;color:${VERDE};">✓</div>
             <h2 style="margin:8px 0 4px;font-family:Georgia,serif;color:${VERDE};font-size:22px;">${t.confirmadaTitulo}</h2>
             <p style="margin:0 0 24px;color:#555;font-size:15px;">${t.hola(escaparHtml(r.cliente_nombre))} ${t.confirmadaIntro}</p>
           </div>`;
    const html = plantillaEmail(`
        ${cabecera}
        ${tabla(filasEstancia(r, t, horas))}
        ${seccion(t.total)}
        ${tabla(filasPrecio(r, t, t.pagado, pagado))}
        ${politica(r, t)}
        ${boton(enlaceReserva(r), t.verReserva, t.guardaEmail)}
        ${llegada(t)}
        <p style="margin:0;color:#888;font-size:13px;">${t.calendarioAdjunto}</p>
        ${contacto(t.dudas)} <p style="margin:8px 0 0;font-size:14px;color:#555;"><em>${t.hastaPronto}</em></p>
    `, idioma);
    return {
        asunto: conCodigo(reenvio ? t.asuntoDatos : t.asuntoConfirmada, r),
        html,
        adjuntos: [{ filename: 'mh-torremolinos.ics', content: calendarioReserva(r, horas), contentType: 'text/calendar; charset=utf-8; method=PUBLISH' }]
    };
}

// Booking cancelled. porTitular: the owner cancelled it (full refund, different wording).
export function correoCancelacion(r: any, reembolso: { pagado: number; comision: number; devuelto: number } | null, porTitular = false): Correo {
    const t = textosEmail(r.cliente_idioma);
    const idioma = r.cliente_idioma;
    const filas: [string, string][] = [];
    if (codigoVisible(r)) filas.push([t.numReserva, codigoVisible(r)]);
    filas.push([t.checkIn, fechaLarga(r.fecha_inicio, idioma)]);
    filas.push([t.checkOut, fechaLarga(r.fecha_fin, idioma)]);
    if (reembolso && reembolso.comision > 0) {
        filas.push([t.importePagado, importeEmail(reembolso.pagado, idioma)]);
        filas.push([t.gastosCancelacion(porcentajeEmail(r.comision_cancelacion_pct)), `−${importeEmail(reembolso.comision, idioma)}`]);
    }
    let filasHtml = filas.map(([e, v], i) => filaEmail(e, v, i % 2 === 0)).join('');
    if (reembolso) filasHtml += filaTotal(t.reembolsado, importeEmail(reembolso.devuelto, idioma));
    const html = plantillaEmail(`
        ${saludo(t, r.cliente_nombre)}
        <p style="${P}">${porTitular ? t.canceladaTitularTexto : t.canceladaTexto}</p>
        ${tabla(filasHtml)}
        ${reembolso ? `<p style="${P}margin-top:16px;">${t.reembolsoTexto(importeEmail(reembolso.devuelto, idioma))}</p>` : ''}
        <p style="${P}">${t.esperamosVerte}</p>
        ${contacto(t.dudasGeneral)}
    `, idioma);
    return { asunto: conCodigo(porTitular ? t.asuntoCanceladaTitular : t.asuntoCancelada, r), html };
}

// The payment came in but the dates had been taken meanwhile: refunded in full
export function correoConflicto(r: any, importe: number): Correo {
    const t = textosEmail(r.cliente_idioma);
    const idioma = r.cliente_idioma;
    const html = plantillaEmail(`
        ${saludo(t, r.cliente_nombre)}
        <p style="${P}">${t.conflictoTexto(fechaCorta(r.fecha_inicio, idioma), fechaCorta(r.fecha_fin, idioma))}</p>
        <p style="${P}">${t.conflictoReembolso(importeEmail(importe, idioma))}</p>
        <p style="${P}">${t.conflictoOtrasFechas} <a href="${urlSitio(baseUrl(), '/book', idioma)}" style="color:${VERDE};">mhtorremolinos.com</a>.</p>
    `, idioma);
    return { asunto: t.asuntoConflicto, html };
}

// Acknowledgement to whoever used the contact form. It does not repeat their message: anyone can
// type any address into the form, and echoing the text would let the site send arbitrary content.
export function correoAcuseContacto(nombre: string, idioma?: string | null): Correo {
    const t = textosEmail(idioma);
    const html = plantillaEmail(`
        ${saludo(t, nombre)}
        <h3 style="margin:0 0 8px;font-family:Georgia,serif;color:${VERDE};font-size:17px;font-weight:normal;">${t.contactoTitulo}</h3>
        <p style="${P}">${t.contactoTexto}</p>
        <p style="${P}">${t.contactoNoResponder}</p>
    `, idioma || 'en');
    return { asunto: t.asuntoContacto, html };
}

// Custom offer sent from the panel. The link is the guest's private access to it.
export function correoOferta(o: any, url: string, horas: { entrada: string; salida: string }): Correo {
    const idioma = o.idioma;
    const t = textosEmail(idioma);
    const noches = nochesReserva(o);
    const intro = o.cliente_nombre
        ? `${t.hola(escaparHtml(o.cliente_nombre))} ${t.ofertaIntro}`
        : t.ofertaIntro.charAt(0).toUpperCase() + t.ofertaIntro.slice(1);
    const filas: [string, string][] = [
        [t.checkIn, `${fechaLarga(o.fecha_inicio, idioma)} · ${t.desdeHora(horas.entrada)}`],
        [t.checkOut, `${fechaLarga(o.fecha_fin, idioma)} · ${t.antesHora(horas.salida)}`],
        [t.noches, String(noches)]
    ];
    const precio = filas.map(([e, v], i) => filaEmail(e, v, i % 2 === 0)).join('')
        + filaTotal(t.ofertaPrecio, importeEmail(o.precio_total, idioma));
    const mascota = o.mascota_permitida
        ? `<p style="margin:8px 0 0;font-size:14px;color:#555;">${t.ofertaMascota(importeEmail(o.precio_mascota, idioma))}</p>` : '';
    const condiciones = o.condiciones
        ? `${seccion(t.ofertaCondiciones)}<p style="${P}white-space:pre-line;">${escaparHtml(o.condiciones)}</p>` : '';
    const html = plantillaEmail(`
        <h2 style="margin:0 0 8px;font-family:Georgia,serif;color:${VERDE};font-size:22px;">${t.ofertaTitulo}</h2>
        <p style="${P}">${intro}</p>
        ${tabla(precio)}
        ${mascota}
        ${politica({ ...o, cliente_idioma: idioma }, t)}
        ${condiciones}
        ${boton(url, t.ofertaBoton, t.ofertaCaduca(fechaCorta(o.caduca, idioma)))}
        <p style="${P}">${t.ofertaNota}</p>
        ${contacto(t.dudasGeneral)}
    `, idioma);
    return { asunto: t.asuntoOferta, html };
}

// ---- Administrator emails (Spanish) --------------------------------------------------------

// Booking rows for the administrators' emails, with every guest-typed value escaped
export function filasAdmin(r: any, extra: [string, string][] = []): string {
    const e = escaparHtml;
    const filas: [string, string][] = [
        ['Reserva', `${codigoVisible(r) || ''} · #${r.id_reserva}`],
        ['Cliente', `${e(r.cliente_nombre)} ${e(r.cliente_apellidos || '')}`],
        ['Email', `<a href="mailto:${e(r.cliente_email)}" style="color:${VERDE};">${e(r.cliente_email)}</a>`],
        ['Teléfono', `${e(r.cliente_prefijo || '')} ${e(r.cliente_telefono || '')}`],
        ['Check-in', fechaCorta(r.fecha_inicio, 'es')],
        ['Check-out', fechaCorta(r.fecha_fin, 'es')],
        ['Huéspedes', `${r.n_personas}${r.bebe ? ' · cuna' : ''}${r.mascota ? ' · mascota' : ''}`],
        ['Tarifa', r.tipo_tarifa === 'no_cancelable' ? 'No cancelable' : 'Cancelable'],
        ...extra
    ];
    if (r.id_oferta) filas.push(['Oferta personalizada', `#${r.id_oferta}`]);
    if (Number(r.descuento_codigo) > 0) filas.push(['Código de descuento', `${e(r.codigo_descuento || '')} (−${importeEmail(Number(r.descuento_codigo), 'es')})`]);
    if (r.nota_adicional) filas.push(['Nota', e(r.nota_adicional)]);
    return tabla(filas.map(([a, b], i) => filaEmail(a, b, i % 2 === 0)).join(''));
}

export function correoAdmin(titulo: string, intro: string, cuerpo = ''): string {
    return plantillaEmail(`
        <h2 style="margin:0 0 12px;font-family:Georgia,serif;color:${VERDE};font-size:19px;">${titulo}</h2>
        ${intro ? `<p style="${P}">${intro}</p>` : ''}
        ${cuerpo}
        <p style="text-align:center;margin:20px 0 0;"><a href="${baseUrl()}/admin" style="display:inline-block;background:${VERDE};color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-size:14px;">Abrir panel de administración</a></p>
    `);
}
