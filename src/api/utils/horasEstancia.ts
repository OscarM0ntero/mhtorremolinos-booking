import { pool } from '../../db.js';

// Check-in and check-out times from the configuration, for the emails and the calendar file
export async function horasEstancia(): Promise<{ entrada: string; salida: string }> {
    const [rows] = await pool.query(
        `SELECT clave, valor FROM configuracion WHERE clave IN ('hora_checkin', 'hora_checkout')`
    ) as any[];
    const valor = (clave: string) => rows.find((r: any) => r.clave === clave)?.valor;
    return { entrada: valor('hora_checkin') || '16:00', salida: valor('hora_checkout') || '11:00' };
}
