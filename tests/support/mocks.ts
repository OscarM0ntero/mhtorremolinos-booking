import { vi } from 'vitest';

// What would leave the machine is replaced for every API test: the mail and reCAPTCHA here,
// Stripe in harness.ts. The database and the rest of the server code are the real ones.

vi.mock('../../src/api/utils/mailer.js', () => {
	const buzon: { para: string; asunto: string; html: string }[] = [];
	const enviarCorreo = async (para: string, asunto: string, html: string) => { buzon.push({ para, asunto, html }); };
	return {
		buzon,
		enviarCorreo,
		enviarCorreoSinFallar: async (para: string, asunto: string, html: string) => {
			await enviarCorreo(para, asunto, html);
			return true;
		},
	};
});

vi.mock('../../src/api/utils/verificarRecaptcha.js', () => ({
	verificarRecaptcha: async (token: string) => token === 'human',
}));
