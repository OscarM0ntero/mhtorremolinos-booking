import ical, { type VEvent } from 'node-ical';
import { pool } from './db.js';
import { enviarCorreo } from './api/utils/mailer.js';
import { plantillaEmail } from './api/utils/emailTemplate.js';

const adminEmails = ['info@mhtorremolinos.com', 'mhtorremolinos@gmail.com'];

// Collisions already reported, so the email is not repeated on every sync (every 15 min).
// It is cleared when the server restarts, so at most one notice is sent per start.
const colisionesAvisadas = new Set<string>();

const THROTTLE_MS = 2 * 60 * 1000; // 2 minutos entre syncs bajo demanda
let ultimaSync: number = 0;

export function sincronizarIcalThrottled(): void {
    const ahora = Date.now();
    if (ahora - ultimaSync < THROTTLE_MS) return;
    ultimaSync = ahora;
    sincronizarIcal().catch(err => console.error('[iCal] On-demand sync error:', err));
}

// The export URLs carry a private token, so they live in the server environment (.env) and never
// in src/environments, which is bundled into the public browser JavaScript.
// Read on every sync (not at import time) so dotenv has already loaded them.
const fuentesIcal = () => [
    { url: process.env['ICAL_BOOKING_URL'], source: 'booking', summaryFilter: 'CLOSED - Not available' },
    { url: process.env['ICAL_AIRBNB_URL'], source: 'airbnb', summaryFilter: 'Reserved' },
].filter((fuente): fuente is { url: string; source: string; summaryFilter: string } => !!fuente.url);

// Converts a UTC date to our local date
function toLocalDateString(date: any) {
    return date.getFullYear() + '-' +
        (date.getMonth() + 1).toString().padStart(2, '0') + '-' +
        date.getDate().toString().padStart(2, '0');
}

// Syncs the Booking and Airbnb iCal calendars with our internal calendar
async function sincronizarIcal() {
    try {
        console.log('[iCal] Starting sync...');

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            const fuentes = fuentesIcal();
            if (fuentes.length < 2) {
                console.warn('[iCal] ICAL_BOOKING_URL and/or ICAL_AIRBNB_URL are not set: that channel is not synced.');
            }

            for (const { url, source, summaryFilter } of fuentes) {
                console.log(`[iCal] Procesando ${source}...`);

                const res = await fetch(url, {
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/113.0.0.0 Safari/537.36',
                        'Accept': 'text/calendar,text/plain',
                        'Accept-Language': 'en-US,en;q=0.9',
                    },
                });

                if (!res.ok) {
                    console.error(`[iCal] Error downloading ${source}: HTTP ${res.status}`);
                    continue;
                }

                const icsText = await res.text();
                const data = ical.parseICS(icsText);

                // Release this channel's previous blocks only once its new calendar has been downloaded
                // and parsed. If the download fails, the old blocks stay in place instead of the dates
                // reopening for sale until the next sync.
                await connection.query(
                    `UPDATE disponibilidad SET estado = 'disponible', fuente = 'local' WHERE fuente = ?`,
                    [source]
                );

                const fechasOcupadas: string[] = [];
                for (const componente of Object.values(data)) {
                    if (componente?.type !== 'VEVENT') continue;
                    const ev = componente as VEvent;
                    if (ev.summary === summaryFilter && ev.start && ev.end) {
                        const start = new Date(ev.start);
                        const end = new Date(ev.end);

                        for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
                            const fechaStr = toLocalDateString(d);
                            fechasOcupadas.push(fechaStr);
                        }
                    }
                }

                console.log(`[iCal] ${source}: ${fechasOcupadas.length} fechas ocupadas.`);

                if (fechasOcupadas.length > 0) {
                    // Dates that did not exist yet are created with the base price: if they were left NULL
                    // they could not be put on sale once the external block disappears.
                    const [[cfgPrecio]] = await connection.query(
                        `SELECT valor FROM configuracion WHERE clave = 'precio_base'`
                    ) as any[];
                    const precioBase = parseFloat(cfgPrecio?.valor) || 150;

                    // An external block must NEVER overwrite a day we have already sold: that happens
                    // when someone books on Booking and on the website almost at the same time (between syncs), and
                    // it used to be overwritten silently, leaving two bookings for the same dates.
                    const marcadores = fechasOcupadas.map(() => '?').join(',');
                    const [vendidas] = await connection.query(
                        `SELECT DATE_FORMAT(d.fecha, '%Y-%m-%d') AS fecha, d.id_reserva,
                                r.cliente_nombre, r.cliente_apellidos, r.cliente_email
                         FROM disponibilidad d
                         JOIN reservas r ON r.id_reserva = d.id_reserva
                         WHERE d.fecha IN (${marcadores}) AND d.estado = 'reservada'
                           AND r.estado_reserva = 'Confirmada'`,
                        fechasOcupadas
                    ) as any[];

                    const enConflicto = new Set(vendidas.map((v: any) => v.fecha));
                    const importables = fechasOcupadas.filter(f => !enConflicto.has(f));

                    if (importables.length > 0) {
                        const placeholders = importables.map(() => '(?, ?, ?, ?, NULL)').join(', ');
                        const values = importables.flatMap(f => [f, precioBase, source, source]);
                        await connection.query(`
                            INSERT INTO disponibilidad (fecha, precio, estado, fuente, id_reserva)
                            VALUES ${placeholders}
                            ON DUPLICATE KEY UPDATE estado = VALUES(estado), fuente = VALUES(fuente), actualizado = CURRENT_TIMESTAMP
                        `, values);
                    }

                    if (vendidas.length > 0) {
                        await avisarColision(source, vendidas);
                    }
                }
            }

            await connection.commit();
            console.log('[iCal] Sync completed successfully.');
        } catch (err) {
            await connection.rollback();
            console.error('[iCal] Error during sync:', err);
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error('[iCal] Error general:', error);
    }
}

export { sincronizarIcal };


// Tells the administrators that an external channel blocks days we have already sold.
// The day stays ours: the administrator decides which booking to cancel.
async function avisarColision(source: string, vendidas: any[]): Promise<void> {
    const porReserva = new Map<number, { nombre: string; email: string; fechas: string[] }>();
    for (const v of vendidas) {
        if (!porReserva.has(v.id_reserva)) {
            porReserva.set(v.id_reserva, {
                nombre: `${v.cliente_nombre || ''} ${v.cliente_apellidos || ''}`.trim(),
                email: v.cliente_email,
                fechas: []
            });
        }
        porReserva.get(v.id_reserva)!.fechas.push(v.fecha);
    }

    for (const [idReserva, datos] of porReserva) {
        const clave = `${source}:${idReserva}:${datos.fechas.sort().join(',')}`;
        if (colisionesAvisadas.has(clave)) continue;
        colisionesAvisadas.add(clave);

        console.warn(`[iCal] CONFLICT: ${source} blocks days already sold for booking #${idReserva}: ${datos.fechas.join(', ')}`);

        const filas = datos.fechas.map(f => `<li>${f}</li>`).join('');
        for (const admin of adminEmails) {
            await enviarCorreo(admin, `Conflicto de fechas con ${source} — reserva #${idReserva}`, plantillaEmail(`
                <h2 style="margin:0 0 8px;font-family:Georgia,serif;color:#3F4B3A;font-size:20px;">Posible doble reserva</h2>
                <p style="margin:0 0 14px;color:#555;font-size:15px;">
                    <strong>${source}</strong> ha bloqueado fechas que ya tenemos vendidas en la web con la
                    reserva <strong>#${idReserva}</strong> (${datos.nombre}, ${datos.email}).
                </p>
                <ul style="margin:0 0 14px;color:#555;font-size:15px;">${filas}</ul>
                <p style="margin:0 0 14px;color:#555;font-size:15px;">
                    Los días se han mantenido asignados a nuestra reserva; el bloqueo externo NO se ha importado.
                    Hay que decidir qué reserva se conserva: si se cancela la nuestra desde el panel, se reembolsa
                    automáticamente al huésped.
                </p>
                <p style="margin:0;font-size:13px;color:#999;">Este aviso solo se envía una vez por conflicto.</p>
            `));
        }
    }
}
