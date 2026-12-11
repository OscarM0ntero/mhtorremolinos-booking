// Users backend
import express, { Request, Response } from 'express';
import { pool } from '../db.js';
import { verificarToken } from './middleware/verificarToken.js';
import { generarContrasenaTemporal, hashearContrasena } from './utils/password.js';
import { enviarCorreo } from './utils/mailer.js';
import { crearUsuario } from './utils/usuarios.js';
import { plantillaEmail, escaparHtml } from './utils/emailTemplate.js';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { secret } from '../db.js';

const BASE_URL = process.env['BASE_URL'] || 'https://www.mhtorremolinos.com';

interface RequestConUsuario extends Request {
	usuario?: {
		id: number;
		rol: string;
		nombre?: string;
		[key: string]: any;
	};
}

const router = express.Router();

router.get('/me', verificarToken, async (req: RequestConUsuario, res: Response) => {
	const id = req.usuario?.id;
	if (!id) return res.status(401).json({ error: 'Token inválido' });

	try {
		const [filas] = await pool.query(
			`SELECT nombre, apellidos, email, prefijo, telefono FROM usuarios WHERE id_usuario = ?`,
			[id]
		) as unknown as [any[]];

		if (Array.isArray(filas) && filas.length === 0) {
			return res.status(404).json({ error: 'Usuario no encontrado' });
		}

		return res.json(filas[0]);
	} catch (err) {
		console.error('Error getting user data:', err);
		return res.status(500).json({ error: 'Error en el servidor' });
	}
});

router.put('/me', verificarToken, async (req: RequestConUsuario, res: Response) => {
	const id = req.usuario?.id;
	if (!id) return res.status(401).json({ error: 'Token inválido' });

	const { nombre, apellidos, email, prefijo, telefono } = req.body;

	try {
		await pool.query(
			`UPDATE usuarios SET nombre = ?, apellidos = ?, email = ?, prefijo = ?, telefono = ? WHERE id_usuario = ?`,
			[nombre, apellidos, email, prefijo, telefono, id]
		);

		return res.json({ mensaje: 'Datos actualizados correctamente' });
	} catch (err) {
		console.error('Error updating user data:', err);
		return res.status(500).json({ error: 'Error en el servidor' });
	}
});

router.put('/me/password', verificarToken, async (req: RequestConUsuario, res: Response) => {
	const id = req.usuario?.id;
	if (!id) return res.status(401).json({ error: 'Token inválido' });

	const { actual, nueva, confirmar } = req.body;

	if (!actual || !nueva || !confirmar) {
		return res.status(400).json({ error: 'Faltan campos' });
	}

	if (nueva !== confirmar) {
		return res.status(400).json({ error: 'Las contraseñas no coinciden' });
	}

	try {
		const [filas] = await pool.query(
			`SELECT contrasena FROM usuarios WHERE id_usuario = ?`,
			[id]
		) as unknown as [any[]];

		const contrasenaHash = filas[0]?.contrasena;
		const actualHash = hashearContrasena(actual);

		if (actualHash !== contrasenaHash) {
			return res.status(403).json({ error: 'La contraseña actual es incorrecta' });
		}

		const nuevaHash = hashearContrasena(nueva);
		await pool.query(
			`UPDATE usuarios SET contrasena = ? WHERE id_usuario = ?`,
			[nuevaHash, id]
		);

		return res.json({ mensaje: 'Contraseña actualizada correctamente' });
	} catch (err) {
		console.error('Error updating password:', err);
		return res.status(500).json({ error: 'Error en el servidor' });
	}
});


router.get('/', verificarToken, async (req: RequestConUsuario, res: Response) => {
	if (req.usuario?.rol !== 'administrador') {
		return res.status(403).json({ error: 'Acceso denegado' });
	}

	try {
		const [usuarios] = await pool.query(
			`SELECT id_usuario, nombre, apellidos, email, prefijo, telefono, rol FROM usuarios`
		) as unknown as [any[]];

		return res.json(usuarios);
	} catch (err) {
		console.error('Error getting users:', err);
		return res.status(500).json({ error: 'Error en el servidor' });
	}
});

// Update a user by ID
router.put('/:id', verificarToken, async (req: RequestConUsuario, res: Response) => {
	if (req.usuario?.rol !== 'administrador') {
		return res.status(403).json({ error: 'Acceso denegado' });
	}

	const { nombre, apellidos, email, prefijo, telefono, rol } = req.body;
	const { id } = req.params;

	try {
		await pool.query(
			`UPDATE usuarios SET nombre = ?, apellidos = ?, email = ?, prefijo = ?, telefono = ?, rol = ? WHERE id_usuario = ?`,
			[nombre, apellidos, email, prefijo, telefono, rol, id]
		);
		return res.json({ mensaje: 'Usuario actualizado correctamente' });
	} catch (err) {
		console.error('Error updating user:', err);
		return res.status(500).json({ error: 'Error en el servidor' });
	}
});

// Delete a user by ID
router.delete('/:id', verificarToken, async (req: RequestConUsuario, res: Response) => {
	if (req.usuario?.rol !== 'administrador') {
		return res.status(403).json({ error: 'Acceso denegado' });
	}

	const { id } = req.params;

	try {
		await pool.query(`DELETE FROM usuarios WHERE id_usuario = ?`, [id]);
		return res.json({ mensaje: 'Usuario eliminado correctamente' });
	} catch (err) {
		console.error('Error deleting user:', err);
		return res.status(500).json({ error: 'Error en el servidor' });
	}
});

router.post('/crear', verificarToken, async (req: RequestConUsuario, res: Response) => {
	if (req.usuario?.rol !== 'administrador') {
		return res.status(403).json({ error: 'Acceso denegado' });
	}

	const { nombre, apellidos, email, telefono, prefijo, rol } = req.body;

	if (!nombre || !apellidos || !email || !telefono || !prefijo || !rol) {
		return res.status(400).json({ error: 'Faltan campos obligatorios' });
	}

	try {
		const id_usuario = await crearUsuario(nombre, apellidos, email, telefono, prefijo, rol);
		return res.status(201).json({ mensaje: 'Usuario creado correctamente', id_usuario });
	} catch (error) {
		console.error('Error creating user:', error);
		return res.status(500).json({ error: 'Error al crear usuario' });
	}
});

// Password recovery in two steps. Before, asking for it changed the password at once, so anyone
// who knew an administrator's email could lock them out of the panel. Now the request only sends
// a link; the password changes when the owner of the mailbox opens it and confirms.
//
// The link is a signed token valid for one hour, tied to the current password: once the password
// changes (by this link or by hand) every link sent before stops working.
const PROPOSITO_RECUPERAR = 'recuperar-contrasena';
const ultimaRecuperacion = new Map<string, number>();

function huellaContrasena(hash: string): string {
	return crypto.createHash('sha256').update(String(hash)).digest('hex').slice(0, 16);
}

function paginaRecuperar(titulo: string, cuerpo: string): string {
	return plantillaEmail(`
		<h2 style="margin:0 0 12px;font-family:Georgia,serif;color:#3F4B3A;font-size:20px;">${titulo}</h2>
		${cuerpo}
	`);
}

router.post('/recover', async (req: Request, res: Response) => {
	const { email } = req.body;
	const respuesta = { mensaje: 'Si el correo está registrado, se enviará un enlace para restablecer la contraseña' };

	if (!email) {
		return res.status(400).json({ error: 'El correo es obligatorio' });
	}

	try {
		// At most one email per address every 10 minutes, so the form cannot be used to flood a mailbox
		const clave = String(email).trim().toLowerCase();
		const ahora = Date.now();
		if (ahora - (ultimaRecuperacion.get(clave) || 0) < 10 * 60 * 1000) {
			return res.status(200).json(respuesta);
		}
		ultimaRecuperacion.set(clave, ahora);

		const [usuarios] = await pool.query(
			`SELECT id_usuario, nombre, contrasena FROM usuarios WHERE email = ?`,
			[email]
		) as any[];

		// Give no hint about whether the email exists
		if (usuarios.length === 0 || !secret) {
			return res.status(200).json(respuesta);
		}

		const usuario = usuarios[0];
		const token = jwt.sign(
			{ id: usuario.id_usuario, p: PROPOSITO_RECUPERAR, h: huellaContrasena(usuario.contrasena) },
			secret,
			{ expiresIn: '1h' }
		);
		const enlace = `${BASE_URL}/api/usuarios/recover/confirmar?token=${encodeURIComponent(token)}`;

		await enviarCorreo(email, 'Restablecer tu contraseña — M&H Torremolinos', paginaRecuperar(
			`Hola ${escaparHtml(usuario.nombre)},`,
			`<p style="margin:0 0 16px;color:#555;font-size:15px;line-height:1.5;">Alguien ha pedido restablecer la contraseña de tu cuenta. Si has sido tú, abre este enlace en la próxima hora y te enviaremos una contraseña temporal nueva:</p>
			 <p style="text-align:center;margin:24px 0;"><a href="${enlace}" style="display:inline-block;background:#3F4B3A;color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-size:15px;">Restablecer contraseña</a></p>
			 <p style="margin:0;color:#888;font-size:13px;">Si no lo has pedido tú, ignora este correo: tu contraseña no ha cambiado.</p>`
		));

		return res.status(200).json(respuesta);

	} catch (error) {
		console.error('Error recovering password:', error);
		return res.status(500).json({ error: 'Error al procesar la solicitud' });
	}
});

function verificarTokenRecuperar(token: unknown): { id: number; h: string } | null {
	if (typeof token !== 'string' || !secret) return null;
	try {
		const datos = jwt.verify(token, secret) as any;
		return datos?.p === PROPOSITO_RECUPERAR ? datos : null;
	} catch {
		return null;
	}
}

// GET: a page with a button. Email clients and link scanners open links on their own; a GET
// that changed the password would let them do it. Only the POST from the button changes it.
router.get('/recover/confirmar', (req: Request, res: Response) => {
	const token = req.query['token'];
	res.setHeader('Content-Type', 'text/html; charset=utf-8');
	res.setHeader('Cache-Control', 'no-store');
	res.setHeader('Referrer-Policy', 'no-referrer');
	res.setHeader('X-Robots-Tag', 'noindex');
	if (!verificarTokenRecuperar(token)) {
		return res.status(400).send(paginaRecuperar('Enlace no válido',
			`<p style="color:#555;font-size:15px;">El enlace ha caducado o ya se ha usado. Puedes pedir otro desde <a href="${BASE_URL}/iniciar-sesion/recover" style="color:#3F4B3A;">la página de acceso</a>.</p>`));
	}
	return res.send(paginaRecuperar('Restablecer contraseña', `
		<p style="color:#555;font-size:15px;">Pulsa el botón y te enviaremos por correo una contraseña temporal nueva.</p>
		<form method="post" action="${BASE_URL}/api/usuarios/recover/confirmar" style="text-align:center;margin:24px 0;">
			<input type="hidden" name="token" value="${escaparHtml(token)}">
			<button type="submit" style="background:#3F4B3A;color:#fff;border:0;padding:12px 28px;border-radius:6px;font-size:15px;cursor:pointer;">Enviarme una contraseña nueva</button>
		</form>`));
});

router.post('/recover/confirmar', express.urlencoded({ extended: false }), async (req: Request, res: Response) => {
	res.setHeader('Content-Type', 'text/html; charset=utf-8');
	res.setHeader('Cache-Control', 'no-store');
	const datos = verificarTokenRecuperar(req.body?.token);
	const invalido = () => res.status(400).send(paginaRecuperar('Enlace no válido',
		`<p style="color:#555;font-size:15px;">El enlace ha caducado o ya se ha usado. Puedes pedir otro desde <a href="${BASE_URL}/iniciar-sesion/recover" style="color:#3F4B3A;">la página de acceso</a>.</p>`));
	if (!datos) return invalido();

	try {
		const [usuarios] = await pool.query(
			`SELECT id_usuario, nombre, email, contrasena FROM usuarios WHERE id_usuario = ?`,
			[datos.id]
		) as any[];
		const usuario = usuarios[0];
		// Tied to the password it was issued for: a used or outdated link does nothing
		if (!usuario || huellaContrasena(usuario.contrasena) !== datos.h) return invalido();

		const nuevaPassword = generarContrasenaTemporal();
		await pool.query(
			`UPDATE usuarios SET contrasena = ? WHERE id_usuario = ?`,
			[hashearContrasena(nuevaPassword), usuario.id_usuario]
		);

		await enviarCorreo(usuario.email, 'Tu contraseña temporal — M&H Torremolinos', paginaRecuperar(
			`Hola ${escaparHtml(usuario.nombre)},`,
			`<p style="margin:0 0 12px;color:#555;font-size:15px;">Tu nueva contraseña temporal es:</p>
			 <p style="margin:0 0 16px;font-size:18px;font-family:monospace;color:#333;"><strong>${escaparHtml(nuevaPassword)}</strong></p>
			 <p style="margin:0;color:#555;font-size:15px;">Inicia sesión y cámbiala desde tu perfil: <a href="${BASE_URL}/iniciar-sesion" style="color:#3F4B3A;">Iniciar sesión</a></p>`
		));

		return res.send(paginaRecuperar('Contraseña enviada',
			`<p style="color:#555;font-size:15px;">Te hemos enviado por correo una contraseña temporal. <a href="${BASE_URL}/iniciar-sesion" style="color:#3F4B3A;">Iniciar sesión</a></p>`));
	} catch (error) {
		console.error('Error confirming password recovery:', error);
		return res.status(500).send(paginaRecuperar('Algo ha fallado', '<p style="color:#555;font-size:15px;">No se ha podido completar. Inténtalo de nuevo en unos minutos.</p>'));
	}
});

export default router;
