// Contact backend, for the contact form
import express from 'express';
import { enviarCorreo, enviarCorreoSinFallar } from './utils/mailer.js';
import { verificarRecaptcha } from './utils/verificarRecaptcha.js';
import { escaparHtml, filaEmail } from './utils/emailTemplate.js';
import { ADMIN_EMAILS, correoAdmin, correoAcuseContacto } from './utils/correosReserva.js';

const router = express.Router();

// At most one acknowledgement per address every 6 hours: the form accepts any address, so
// without a limit it could be used to send our emails to someone again and again.
const ultimoAcuse = new Map<string, number>();
const ESPERA_ACUSE_MS = 6 * 60 * 60 * 1000;

function puedeEnviarAcuse(email: string): boolean {
    const ahora = Date.now();
    for (const [clave, momento] of ultimoAcuse) {
        if (ahora - momento > ESPERA_ACUSE_MS) ultimoAcuse.delete(clave);
    }
    const clave = email.trim().toLowerCase();
    if (ultimoAcuse.has(clave)) return false;
    ultimoAcuse.set(clave, ahora);
    return true;
}

router.post('/', async (req, res) => {
    const { nombre, email, telefono, fechas, mensaje, recaptcha, idioma } = req.body;

    const esValido = await verificarRecaptcha(recaptcha);
    if (!esValido) {
        return res.status(400).json({ error: 'Fallo en reCAPTCHA' });
    }

    try {
        // Everything the visitor typed is escaped: it goes into an email to the administrators
        const e = escaparHtml;
        const filas = [
            filaEmail('Nombre', e(nombre), true),
            filaEmail('Email', e(email)),
            filaEmail('Teléfono', e(telefono || '—'), true),
            filaEmail('Fechas', e(String(fechas || '—').slice(0, 120))),
            filaEmail('Idioma', e(idioma || '—'))
        ].join('');
        const html = correoAdmin(
            'Nuevo mensaje de contacto',
            '',
            `<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;">${filas}</table>
             <p style="margin:0;padding:14px 16px;background:#f5f8f3;border-radius:6px;color:#333;font-size:15px;line-height:1.5;white-space:pre-wrap;">${e(mensaje)}</p>`
        );

        // Send to every admin address
        for (const destino of ADMIN_EMAILS) {
            await enviarCorreo(destino, 'Mensaje desde formulario de contacto', html, { replyTo: email });
        }

        // Acknowledgement to the visitor, in their language; a failure does not undo the message
        if (typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && puedeEnviarAcuse(email)) {
            const acuse = correoAcuseContacto(String(nombre || ''), idioma);
            await enviarCorreoSinFallar(email, acuse.asunto, acuse.html, { replyTo: 'info@mhtorremolinos.com' });
        }
        return res.status(200).json({ mensaje: 'Mensaje enviado' });
    } catch (err: unknown) {
        console.error('[POST /api/contact]', err);
        return res.status(500).json({ error: 'Error al enviar el mensaje' });
    }
});

export default router;
