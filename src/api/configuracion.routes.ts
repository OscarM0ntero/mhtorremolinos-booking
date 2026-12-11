import express from 'express';
import { pool } from '../db.js';
import { verificarToken } from './middleware/verificarToken.js';
import { verificarAdmin } from './middleware/verificarAdmin.js';

const router = express.Router();

// Only keys the public site needs to read; everything else requires the admin role,
// so that adding a sensitive key to `configuracion` does not expose it by accident.
// Settings that may be left empty (an empty WhatsApp number hides it on the contact page)
const CLAVES_OPCIONALES = ['whatsapp'];

const CLAVES_PUBLICAS = ['descuento_no_cancelable', 'dias_cancelacion', 'precio_mascota', 'min_noches',
    'hora_checkin', 'hora_checkout', 'comision_cancelacion', 'max_noches', 'max_noches_cancelable', 'iva_porcentaje', 'whatsapp'];

// GET /api/configuracion/:clave — public only for CLAVES_PUBLICAS
router.get('/:clave', (req, res, next) => {
    if (CLAVES_PUBLICAS.includes(req.params.clave)) return next();
    return verificarAdmin(req, res, next);
}, async (req, res) => {
    const { clave } = req.params;
    try {
        const [rows] = await pool.query(
            'SELECT valor, descripcion FROM configuracion WHERE clave = ?',
            [clave]
        ) as any[];
        if (rows.length === 0) return res.status(404).json({ error: 'Clave no encontrada' });
        return res.json({ clave, valor: rows[0].valor, descripcion: rows[0].descripcion });
    } catch (err) {
        console.error('[GET /api/configuracion/:clave]', err);
        return res.status(500).json({ error: 'Error al obtener configuración' });
    }
});

// PUT /api/configuracion/:clave — admin only
router.put('/:clave', verificarToken, async (req: any, res) => {
    if (req.usuario?.rol !== 'administrador') {
        return res.status(403).json({ error: 'Acceso denegado' });
    }
    const { clave } = req.params;
    const { valor } = req.body;
    const vacio = valor === undefined || valor === null || String(valor).trim() === '';
    if (vacio && !CLAVES_OPCIONALES.includes(clave)) {
        return res.status(400).json({ error: 'El valor es obligatorio' });
    }
    try {
        const [result] = await pool.query(
            'UPDATE configuracion SET valor = ? WHERE clave = ?',
            [vacio ? '' : String(valor).trim(), clave]
        ) as any[];
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Clave no encontrada' });
        return res.json({ mensaje: 'Configuración actualizada' });
    } catch (err) {
        console.error('[PUT /api/configuracion/:clave]', err);
        return res.status(500).json({ error: 'Error al actualizar configuración' });
    }
});

export default router;
