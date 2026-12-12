import express from 'express';
import { pool } from '../db.js';
import { verificarAdmin } from './middleware/verificarAdmin.js';
import {
    COLUMNAS_CODIGO, CodigoDescuento, comprobarCodigo, normalizarCodigo
} from './utils/codigosDescuento.js';

const router = express.Router();

// ---------------------------------------------------------------------------
// Public: check a code from the booking form, before paying
// ---------------------------------------------------------------------------

// A code is a short guessable word, so wrong guesses are limited per IP. Only codes that do not
// exist count: the form checks a valid code again every time the guest changes the dates.
const fallosPorIp = new Map<string, { n: number; hasta: number }>();
const LIMITE_FALLOS = 15;
const VENTANA_MS = 2 * 60 * 1000;

/**
 * Counts the attempt as a wrong guess before looking the code up, so that many at once cannot
 * slip through; the caller takes it back (`n--`) if the code exists. Null once over the limit.
 */
function anotarIntento(ip: string): { n: number } | null {
    const ahora = Date.now();
    let registro = fallosPorIp.get(ip);
    if (!registro || ahora > registro.hasta) {
        registro = { n: 0, hasta: ahora + VENTANA_MS };
        fallosPorIp.set(ip, registro);
    }
    if (registro.n >= LIMITE_FALLOS) return null;
    registro.n++;
    return registro;
}

/** Bookings already using a code; cancelled ones give their use back. */
export async function usosCodigo(idCodigo: number, conexion: any = pool): Promise<number> {
    const [[fila]] = await conexion.query(
        `SELECT COUNT(*) AS n FROM reservas WHERE id_codigo = ? AND estado_reserva <> 'Cancelada'`, [idCodigo]
    ) as any[];
    return Number(fila?.n) || 0;
}

// POST /api/codigos/validar { codigo, fechaInicio, fechaFin, tipo_tarifa, descuentoNoCancelable }
// Answers whether the code applies to that stay and what it is worth; the booking itself checks
// it all again, and only that check counts.
router.post('/validar', async (req, res) => {
    const intento = anotarIntento(req.ip || 'desconocida');
    if (!intento) return res.status(429).json({ motivo: 'LIMITE' });
    const codigo = normalizarCodigo(req.body?.codigo);
    const inicio = String(req.body?.fechaInicio || '');
    const fin = String(req.body?.fechaFin || '');
    if (!codigo) return res.status(422).json({ motivo: 'NO_EXISTE' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fin) || fin <= inicio) {
        return res.status(400).json({ motivo: 'FECHAS' });
    }
    const noches = Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86400000);
    try {
        const [filas] = await pool.query(`SELECT ${COLUMNAS_CODIGO} FROM codigos_descuento WHERE codigo = ?`, [codigo]) as any[];
        const c: CodigoDescuento | undefined = filas[0];
        // Switched-off codes get the same answer as those that do not exist, and count the same
        if (!c || !c.activo) return res.status(422).json({ motivo: 'NO_EXISTE' });
        intento.n--;
        const motivo = comprobarCodigo(c, { inicio, fin, noches }, await usosCodigo(c.id_codigo));
        if (motivo) return res.status(422).json({ motivo, minNoches: c.min_noches });
        return res.json({
            codigo: c.codigo,
            tipo: c.tipo,
            valor: Number(c.valor),
            valido_cancelable: !!c.valido_cancelable
        });
    } catch (err) {
        console.error('[POST /api/codigos/validar]', err);
        return res.status(500).json({ motivo: 'ERROR' });
    }
});

// ---------------------------------------------------------------------------
// Admin: manage the codes
// ---------------------------------------------------------------------------

const fechaONull = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const enteroONull = (v: unknown) => {
    const n = Number(v);
    return v === null || v === undefined || v === '' || !Number.isInteger(n) || n < 1 ? null : n;
};

/** The fields of a code from the request, or an error message. */
function leerCodigo(body: any): { datos: any[] } | { error: string } {
    const codigo = normalizarCodigo(body?.codigo);
    if (!codigo) return { error: 'El código debe tener de 3 a 30 letras, números o guiones' };
    const tipo = body?.tipo === 'fijo' ? 'fijo' : 'porcentaje';
    const valor = Number(body?.valor);
    if (!Number.isFinite(valor) || valor <= 0 || (tipo === 'porcentaje' && valor > 100)) {
        return { error: tipo === 'porcentaje' ? 'El porcentaje debe estar entre 0 y 100' : 'El importe debe ser mayor que 0' };
    }
    const validoDesde = fechaONull(body?.valido_desde);
    const validoHasta = fechaONull(body?.valido_hasta);
    const estanciaDesde = fechaONull(body?.estancia_desde);
    const estanciaHasta = fechaONull(body?.estancia_hasta);
    if (validoDesde && validoHasta && validoHasta < validoDesde) return { error: 'Las fechas de uso están al revés' };
    if (estanciaDesde && estanciaHasta && estanciaHasta < estanciaDesde) return { error: 'Las fechas de estancia están al revés' };
    const campana = String(body?.campana ?? '').trim().slice(0, 80) || null;
    return {
        datos: [codigo, campana, tipo, valor, validoDesde, validoHasta, estanciaDesde, estanciaHasta,
            enteroONull(body?.min_noches), enteroONull(body?.max_usos),
            body?.valido_cancelable === true || body?.valido_cancelable === 1 ? 1 : 0,
            body?.activo === false || body?.activo === 0 ? 0 : 1]
    };
}

// GET /api/codigos — every code with its uses and the euros it has taken off
router.get('/', verificarAdmin, async (_req, res) => {
    try {
        const [filas] = await pool.query(
            `SELECT c.id_codigo, c.codigo, c.campana, c.tipo, c.valor,
                    DATE_FORMAT(c.valido_desde, '%Y-%m-%d') AS valido_desde, DATE_FORMAT(c.valido_hasta, '%Y-%m-%d') AS valido_hasta,
                    DATE_FORMAT(c.estancia_desde, '%Y-%m-%d') AS estancia_desde, DATE_FORMAT(c.estancia_hasta, '%Y-%m-%d') AS estancia_hasta,
                    c.min_noches, c.max_usos, c.valido_cancelable, c.activo,
                    COUNT(r.id_reserva) AS usos,
                    COALESCE(SUM(r.descuento_codigo), 0) AS total_descontado,
                    COALESCE(SUM(r.precio_total), 0) AS total_reservado
               FROM codigos_descuento c
               LEFT JOIN reservas r ON r.id_codigo = c.id_codigo AND r.estado_reserva <> 'Cancelada'
              GROUP BY c.id_codigo
              ORDER BY c.activo DESC, c.creado_en DESC`
        ) as any[];
        return res.json(filas);
    } catch (err) {
        console.error('[GET /api/codigos]', err);
        return res.status(500).json({ error: 'Error al obtener los códigos' });
    }
});

// POST /api/codigos — new code
router.post('/', verificarAdmin, async (req, res) => {
    const leido = leerCodigo(req.body);
    if ('error' in leido) return res.status(400).json({ error: leido.error });
    try {
        const [resultado] = await pool.query(
            `INSERT INTO codigos_descuento
               (codigo, campana, tipo, valor, valido_desde, valido_hasta, estancia_desde, estancia_hasta,
                min_noches, max_usos, valido_cancelable, activo)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, leido.datos
        ) as any[];
        return res.status(201).json({ id_codigo: resultado.insertId });
    } catch (err: any) {
        if (err?.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un código con ese nombre' });
        console.error('[POST /api/codigos]', err);
        return res.status(500).json({ error: 'Error al crear el código' });
    }
});

// PUT /api/codigos/:id — edit a code. Bookings that already used it keep their own copy.
router.put('/:id', verificarAdmin, async (req, res) => {
    const leido = leerCodigo(req.body);
    if ('error' in leido) return res.status(400).json({ error: leido.error });
    try {
        const [resultado] = await pool.query(
            `UPDATE codigos_descuento SET codigo = ?, campana = ?, tipo = ?, valor = ?, valido_desde = ?, valido_hasta = ?,
                    estancia_desde = ?, estancia_hasta = ?, min_noches = ?, max_usos = ?, valido_cancelable = ?, activo = ?
              WHERE id_codigo = ?`, [...leido.datos, req.params['id']]
        ) as any[];
        if (resultado.affectedRows === 0) return res.status(404).json({ error: 'Código no encontrado' });
        return res.json({ mensaje: 'Código actualizado' });
    } catch (err: any) {
        if (err?.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un código con ese nombre' });
        console.error('[PUT /api/codigos/:id]', err);
        return res.status(500).json({ error: 'Error al actualizar el código' });
    }
});

// DELETE /api/codigos/:id — only codes nobody has used; used ones are deactivated instead,
// so the statistics of their campaign are kept
router.delete('/:id', verificarAdmin, async (req, res) => {
    try {
        const [[usado]] = await pool.query(`SELECT COUNT(*) AS n FROM reservas WHERE id_codigo = ?`, [req.params['id']]) as any[];
        if (Number(usado?.n) > 0) {
            return res.status(409).json({ error: 'Este código ya se ha usado en reservas: desactívalo en lugar de borrarlo' });
        }
        const [resultado] = await pool.query(`DELETE FROM codigos_descuento WHERE id_codigo = ?`, [req.params['id']]) as any[];
        if (resultado.affectedRows === 0) return res.status(404).json({ error: 'Código no encontrado' });
        return res.json({ mensaje: 'Código eliminado' });
    } catch (err) {
        console.error('[DELETE /api/codigos/:id]', err);
        return res.status(500).json({ error: 'Error al eliminar el código' });
    }
});

export default router;
