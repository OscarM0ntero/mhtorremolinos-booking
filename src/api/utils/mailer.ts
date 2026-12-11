import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import { textoPlano } from './emailTemplate.js';

dotenv.config();

const puerto = parseInt(process.env['EMAIL_PORT'] || '587', 10);

// The SMTP server's certificate is verified (Node's default). On 587 STARTTLS is mandatory:
// without requireTLS, a connection that never upgraded would send the password in clear text.
export const transporter = nodemailer.createTransport({
    host: process.env['EMAIL_HOST'],
    port: puerto,
    secure: puerto === 465,
    requireTLS: puerto !== 465,
    auth: {
        user: process.env['EMAIL_USER'],
        pass: process.env['EMAIL_PASS']
    }
});

transporter.verify((err) => {
    if (err) {
        console.error('SMTP error:', err);
    } else {
        console.log('SMTP connection OK');
    }
});

export interface OpcionesCorreo {
    replyTo?: string;
    adjuntos?: { filename: string; content: string; contentType: string }[];
}

export async function enviarCorreo(
    destino: string,
    asunto: string,
    html: string,
    opciones: OpcionesCorreo = {}
) {
    await transporter.sendMail({
        from: `"M&H Torremolinos" <${process.env['EMAIL_USER']}>`,
        to: destino,
        subject: asunto,
        html,
        text: textoPlano(html),
        replyTo: opciones.replyTo,
        attachments: opciones.adjuntos
    });
}

// For emails sent after something has already happened (a payment confirmed, a refund made):
// a failed email must not turn into an error for that action. Before, a confirmation whose email
// failed was never sent again (Stripe retried, but the booking was already confirmed), and a guest
// whose cancellation had gone through was told it had failed. The failure is logged instead.
export async function enviarCorreoSinFallar(
    destino: string,
    asunto: string,
    html: string,
    opciones: OpcionesCorreo = {}
): Promise<boolean> {
    try {
        await enviarCorreo(destino, asunto, html, opciones);
        return true;
    } catch (err) {
        console.error(`[mail] could not send "${asunto}":`, err);
        return false;
    }
}

