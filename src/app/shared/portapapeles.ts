/**
 * Copies a text and says whether it worked. Some mobile browsers (in-app ones above all) have
 * no navigator.clipboard or refuse it: there, the old copy command still works.
 */
export async function copiarAlPortapapeles(texto: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(texto);
		return true;
	} catch {
		return copiarConSeleccion(texto);
	}
}

function copiarConSeleccion(texto: string): boolean {
	const campo = document.createElement('textarea');
	campo.value = texto;
	campo.readOnly = true; // no keyboard on phones
	campo.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
	document.body.appendChild(campo);
	campo.select();
	campo.setSelectionRange(0, texto.length);
	try {
		return document.execCommand('copy');
	} catch {
		return false;
	} finally {
		campo.remove();
	}
}
