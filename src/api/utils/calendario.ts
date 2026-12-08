// Makes sure the availability calendar always covers the next 12 months.
//
// This used to rely on the MySQL event `extender_calendario`, which inserted ONE day
// a day (today + 12 months). That approach leaves permanent gaps: if the server or the
// event scheduler is down for a day, that specific date is never created, because
// later runs only look at their own "today + 12 months".
//
// This version is self-healing: it checks the whole range, finds the missing dates
// (however long it was down) and creates them in one go.
import { pool } from '../../db.js';

const MESES_HORIZONTE = 12;

function formatearFechaSQL(fecha: Date): string {
    const y = fecha.getFullYear();
    const m = (fecha.getMonth() + 1).toString().padStart(2, '0');
    const d = fecha.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export async function asegurarCalendario(): Promise<void> {
    try {
        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);
        const fin = new Date(hoy);
        fin.setMonth(fin.getMonth() + MESES_HORIZONTE);

        const desdeSQL = formatearFechaSQL(hoy);
        const hastaSQL = formatearFechaSQL(fin);

        const [existentes] = await pool.query(
            `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha FROM disponibilidad WHERE fecha BETWEEN ? AND ?`,
            [desdeSQL, hastaSQL]
        ) as any[];
        const yaEstan = new Set(existentes.map((r: any) => r.fecha));

        const faltan: string[] = [];
        const cursor = new Date(hoy);
        while (cursor <= fin) {
            const f = formatearFechaSQL(cursor);
            if (!yaEstan.has(f)) faltan.push(f);
            cursor.setDate(cursor.getDate() + 1);
        }

        const [[cfg]] = await pool.query(
            `SELECT valor FROM configuracion WHERE clave = 'precio_base'`
        ) as any[];
        const precioBase = parseFloat(cfg?.valor) || 150;

        // Clean-up: a day without a price cannot be sold if it is ever opened
        const [arreglados] = await pool.query(
            `UPDATE disponibilidad SET precio = ? WHERE precio IS NULL AND fecha BETWEEN ? AND ?`,
            [precioBase, desdeSQL, hastaSQL]
        ) as any[];
        if (arreglados.affectedRows > 0) {
            console.log(`[calendar] set the base price on ${arreglados.affectedRows} day(s) that had no price`);
        }

        if (faltan.length === 0) return;

        // New days are created closed: the administrator decides when to open them for sale
        const valores = faltan.map(() => '(?, ?, ?, ?)').join(', ');
        const params: any[] = [];
        for (const f of faltan) params.push(f, precioBase, 'cerrada', 'local');

        const [res] = await pool.query(
            `INSERT IGNORE INTO disponibilidad (fecha, precio, estado, fuente) VALUES ${valores}`,
            params
        ) as any[];

        if (res.affectedRows > 0) {
            console.log(`[calendar] created ${res.affectedRows} missing day(s) (up to ${hastaSQL}, base price ${precioBase}€)`);
        }
    } catch (err) {
        console.error('[calendar] error making sure the date range exists:', err);
    }
}
