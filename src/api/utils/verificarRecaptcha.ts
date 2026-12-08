import dotenv from 'dotenv';

dotenv.config();

const RECAPTCHA_SECRET = process.env['RECAPTCHA_SECRET_KEY'];

export async function verificarRecaptcha(token: string): Promise<boolean> {
    if (!RECAPTCHA_SECRET) {
        return false;
    }

    try {
        const respuesta = await fetch('https://www.google.com/recaptcha/api/siteverify', {
            method: 'POST',
            body: new URLSearchParams({
                secret: RECAPTCHA_SECRET,
                response: token
            })
        });
        if (!respuesta.ok) return false;

        const datos = await respuesta.json() as { success?: boolean };
        return datos.success === true;
    } catch {
        return false;
    }
}
