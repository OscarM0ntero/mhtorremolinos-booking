import { pool } from '../../db.js';
import { generarContrasenaTemporal, hashearContrasena } from './password.js';
import { enviarCorreo } from './mailer.js';
import { plantillaEmail, escaparHtml } from './emailTemplate.js';

export async function crearUsuario(nombre: string, apellidos: string, email: string, telefono: string, prefijo: string, rol: string) {
    // Generate an automatic password
    const passAuto = generarContrasenaTemporal();
    const hash = hashearContrasena(passAuto);

    // Insert into the database
    const [insertado] = await pool.query(
        `INSERT INTO usuarios (nombre, apellidos, email, telefono, prefijo, contrasena, rol)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [nombre, apellidos, email, telefono, prefijo, hash, rol]
    ) as any;

    const id_usuario = insertado.insertId;

    // Send the email
    const base = process.env['BASE_URL'] || 'https://www.mhtorremolinos.com';
    await enviarCorreo(email, 'Tu cuenta ha sido creada — M&H Torremolinos', plantillaEmail(`
        <h2 style="margin:0 0 12px;font-family:Georgia,serif;color:#3F4B3A;font-size:20px;">Hola ${escaparHtml(nombre)},</h2>
        <p style="margin:0 0 12px;color:#555;font-size:15px;">Tu cuenta ha sido creada. Puedes iniciar sesión con estos datos y cambiar la contraseña desde tu perfil:</p>
        <p style="margin:0 0 16px;color:#333;font-size:15px;"><b>Correo:</b> ${escaparHtml(email)}<br/><b>Contraseña:</b> <span style="font-family:monospace;">${escaparHtml(passAuto)}</span></p>
        <p style="text-align:center;margin:24px 0 0;"><a href="${base}/iniciar-sesion" style="display:inline-block;background:#3F4B3A;color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-size:15px;">Iniciar sesión</a></p>
    `));

    return id_usuario;
}
