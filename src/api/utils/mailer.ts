import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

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

export async function enviarCorreo(
    destino: string,
    asunto: string,
    html: string,
    opciones: { replyTo?: string } = {}
) {
    await transporter.sendMail({
        from: `"M&H Torremolinos" <${process.env['EMAIL_USER']}>`,
        to: destino,
        subject: asunto,
        html,
        replyTo: opciones.replyTo
    });
}

