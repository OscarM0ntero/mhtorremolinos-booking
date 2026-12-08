import express from 'express';
import crypto from 'node:crypto';
import { pool, secret } from '../db.js';

const router = express.Router();

const ORGANIZER = 'mailto:info@mhtorremolinos.com';

// Opaque, stable UID per booking.
// `token_acceso` is NOT used directly: this feed is public (Booking and Airbnb read it) and that
// token lets anyone view and CANCEL the booking. A hash with the server secret is published
// instead: just as stable, but it cannot be reversed.
function uidReserva(idReserva: number): string {
    const hash = crypto.createHash('sha256').update(`reserva:${idReserva}:${secret}`).digest('hex');
    return `${hash.slice(0, 32)}@mhtorremolinos.com`;
}

function toIcalDate(dateStr: string): string {
    return dateStr.replace(/-/g, '');
}

// RFC 5545 §3.1: fold lines longer than 75 octets
function foldLine(line: string): string {
    if (line.length <= 75) return line;
    let result = line.slice(0, 75);
    let pos = 75;
    while (pos < line.length) {
        result += '\r\n ' + line.slice(pos, pos + 74);
        pos += 74;
    }
    return result;
}

function buildVEvent(fields: Record<string, string>): string {
    const lines = ['BEGIN:VEVENT'];
    for (const [key, value] of Object.entries(fields)) {
        lines.push(foldLine(`${key}:${value}`));
    }
    lines.push('END:VEVENT');
    return lines.join('\r\n');
}

// Groups consecutive days into [start, exclusive_end] ranges
function agruparConsecutivos(fechas: string[]): { inicio: string; fin: string }[] {
    if (fechas.length === 0) return [];

    const rangos: { inicio: string; fin: string }[] = [];
    let inicioRango = fechas[0];
    let anterior = new Date(fechas[0]);

    for (let i = 1; i < fechas.length; i++) {
        const actual = new Date(fechas[i]);
        const esperado = new Date(anterior);
        esperado.setDate(esperado.getDate() + 1);

        if (actual.toISOString().slice(0, 10) !== esperado.toISOString().slice(0, 10)) {
            const finExclusivo = new Date(anterior);
            finExclusivo.setDate(finExclusivo.getDate() + 1);
            rangos.push({ inicio: inicioRango, fin: finExclusivo.toISOString().slice(0, 10) });
            inicioRango = fechas[i];
        }

        anterior = actual;
    }

    const finExclusivo = new Date(anterior);
    finExclusivo.setDate(finExclusivo.getDate() + 1);
    rangos.push({ inicio: inicioRango, fin: finExclusivo.toISOString().slice(0, 10) });

    return rangos;
}

async function generarIcs(res: express.Response, incluirCerrados: boolean, nombreFichero: string) {
    try {
        // 1. Confirmed bookings from the reservas table (stable UIDs per id_reserva)
        const [reservasRows] = await pool.query(
            `SELECT r.id_reserva,
                    DATE_FORMAT(r.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
                    DATE_FORMAT(r.fecha_fin,    '%Y-%m-%d') AS fecha_fin,
                    r.fecha_creacion
             FROM reservas r
             WHERE r.estado_reserva = 'Confirmada' AND r.fecha_fin >= CURDATE()
             ORDER BY r.fecha_inicio ASC`
        ) as any[];

        // 2. Days closed manually by the admin (not linked to a booking)
        const [cerradasRows] = incluirCerrados
            ? await pool.query(
                `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha
                 FROM disponibilidad
                 WHERE estado = 'cerrada' AND fecha >= CURDATE()
                 ORDER BY fecha ASC`
            ) as any[]
            : [[]];

        const now = new Date();
        const dtstamp = now.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

        const eventos: string[] = [];

        // Events for confirmed bookings
        for (const r of reservasRows as any[]) {
            const created = new Date(r.fecha_creacion)
                .toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

            eventos.push(buildVEvent({
                'UID': uidReserva(r.id_reserva),
                'DTSTAMP': dtstamp,
                'DTSTART;VALUE=DATE': toIcalDate(r.fecha_inicio),
                'DTEND;VALUE=DATE': toIcalDate(r.fecha_fin),
                'SUMMARY': 'CLOSED - Not available',
                'ORGANIZER': ORGANIZER,
                'CREATED': created,
            }));
        }

        // Events for days closed by the admin, grouped into ranges
        const fechasCerradas = (cerradasRows as any[]).map((r: any) => r.fecha as string);
        for (const rango of agruparConsecutivos(fechasCerradas)) {
            eventos.push(buildVEvent({
                'UID': `mht-cerrado-${rango.inicio}@mhtorremolinos.com`,
                'DTSTAMP': dtstamp,
                'DTSTART;VALUE=DATE': toIcalDate(rango.inicio),
                'DTEND;VALUE=DATE': toIcalDate(rango.fin),
                'SUMMARY': 'CLOSED - Not available',
                'ORGANIZER': ORGANIZER,
            }));
        }

        const ics = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//M&H Torremolinos//mhtorremolinos.com//ES',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH',
            ...eventos,
            'END:VCALENDAR',
        ].join('\r\n');

        res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${nombreFichero}"`);
        res.send(ics);
    } catch (err) {
        console.error('[GET /api/ical/export]', err);
        res.status(500).json({ error: 'Error al generar el calendario' });
    }
}

// Full calendar: bookings + days closed manually (the one Booking/Airbnb were already using)
router.get('/export', (_req, res) => generarIcs(res, true, 'mhtorremolinos.ics'));

// Confirmed bookings only, without the days the administrator closed by hand
router.get('/export/reservas', (_req, res) => generarIcs(res, false, 'mhtorremolinos-reservas.ics'));

export default router;
