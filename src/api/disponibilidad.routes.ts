// Availability and calendar backend
import express from 'express';
import { pool } from '../db.js';
import { sincronizarIcalThrottled } from '../icalSync.js';
import { verificarAdmin } from './middleware/verificarAdmin.js';
import { primerDiaReservable } from './utils/fechas.js';

const router = express.Router();

// Days before the first bookable day are reported as closed even if the maintenance job
// (mantenerCalendario) has not closed them in the table yet, e.g. right after midnight.
// The calendar only lets guests pick days shown as available.
const ESTADO_VISIBLE = `CASE WHEN estado = 'disponible' AND fecha < ? THEN 'cerrada' ELSE estado END AS estado`;

router.get('/precio-minimo', async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT MIN(precio) AS precio_minimo
             FROM disponibilidad
             WHERE estado = 'disponible' AND fecha >= ? AND precio IS NOT NULL`,
            [primerDiaReservable()]
        ) as any[];
        const precio = rows[0]?.precio_minimo ?? null;
        return res.json({ precio_minimo: precio });
    } catch (err) {
        console.error('[GET /api/disponibilidad/precio-minimo]', err);
        return res.status(500).json({ error: 'Error al obtener precio mínimo' });
    }
});

router.get('/', async (req, res) => {
	const mes = req.query['mes'] as string;

	if (mes) {
		try {
			const [anioStr, mesStr] = mes.split('-');
			const anio = parseInt(anioStr, 10);
			const mesNum = parseInt(mesStr, 10);

			if (isNaN(anio) || isNaN(mesNum) || mesNum < 1 || mesNum > 12) {
				return res.status(400).json({ error: 'Formato de mes inválido. Debe ser YYYY-MM' });
			}

			const ultimoDia = new Date(anio, mesNum, 0).getDate();
			const inicio = `${anio}-${mesStr.padStart(2, '0')}-01`;
			const fin = `${anio}-${mesStr.padStart(2, '0')}-${ultimoDia.toString().padStart(2, '0')}`;

			const [filas] = await pool.query(
				`SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, precio, ${ESTADO_VISIBLE}, cancelable FROM disponibilidad WHERE fecha BETWEEN ? AND ? ORDER BY fecha ASC`,
				[primerDiaReservable(), inicio, fin]
			);

			return res.json(filas);
		} catch (err) {
			console.error(err);
			return res.status(500).json({ error: 'Error al obtener disponibilidad del mes' });
		}
	}

	sincronizarIcalThrottled();

	try {
		const [filas] = await pool.query(
			`SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, precio, ${ESTADO_VISIBLE}, cancelable, fuente FROM disponibilidad ORDER BY fecha ASC`,
			[primerDiaReservable()]
		);
		return res.json(filas);
	} catch (err) {
		console.error(err);
		return res.status(500).json({ error: 'Error al obtener disponibilidad global' });
	}
});

router.post('/actualizar', verificarAdmin, async (req, res) => {
	const { fechas, precio, estado, cancelable } = req.body;

	if (!fechas || !Array.isArray(fechas) || !estado) {
		return res.status(400).json({ error: 'Faltan datos: fechas (array) y estado son obligatorios.' });
	}

	const connection = await pool.getConnection();
	try {
		await connection.beginTransaction();

		for (const fecha of fechas) {
			const setCancelable = cancelable !== undefined && cancelable !== null;
			if (precio !== undefined && precio !== null) {
				if (setCancelable) {
					await connection.query(
						`UPDATE disponibilidad SET estado = ?, precio = ?, cancelable = ?, actualizado = CURRENT_TIMESTAMP WHERE fecha = ?`,
						[estado, precio, cancelable ? 1 : 0, fecha]
					);
				} else {
					await connection.query(
						`UPDATE disponibilidad SET estado = ?, precio = ?, actualizado = CURRENT_TIMESTAMP WHERE fecha = ?`,
						[estado, precio, fecha]
					);
				}
			} else {
				if (setCancelable) {
					await connection.query(
						`UPDATE disponibilidad SET estado = ?, cancelable = ?, actualizado = CURRENT_TIMESTAMP WHERE fecha = ?`,
						[estado, cancelable ? 1 : 0, fecha]
					);
				} else {
					await connection.query(
						`UPDATE disponibilidad SET estado = ?, actualizado = CURRENT_TIMESTAMP WHERE fecha = ?`,
						[estado, fecha]
					);
				}
			}
		}

		await connection.commit();
		res.json({ success: true });
	} catch (err) {
		await connection.rollback();
		console.error(err);
		res.status(500).json({ error: 'Error al actualizar la disponibilidad.' });
	} finally {
		connection.release();
	}
	return;
});

export default router;
