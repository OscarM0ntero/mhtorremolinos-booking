/* Languages of the public site and how they appear in the address. Spanish has no prefix
   ("/apartamento"); the others go under their code ("/no/apartamento"). Shared by the Angular
   app and by the Express server (src/server.ts), so both agree on every address. */
export const IDIOMAS = ['es', 'en', 'de', 'no'] as const;
export type Idioma = typeof IDIOMAS[number];

export const IDIOMA_PRINCIPAL: Idioma = 'es';

/** Cookie with the language the visitor chose in the selector; the server reads it. */
export const COOKIE_IDIOMA = 'idioma';

export function esIdioma(valor: unknown): valor is Idioma {
	return typeof valor === 'string' && (IDIOMAS as readonly string[]).includes(valor);
}

/** Language of an address: "/de/galeria" -> "de", "/galeria" -> "es". */
export function idiomaDeRuta(ruta: string): Idioma {
	const primero = ruta.split(/[/?#]/)[1];
	return esIdioma(primero) && primero !== IDIOMA_PRINCIPAL ? primero : IDIOMA_PRINCIPAL;
}

/** Address without its language prefix: "/de/galeria?x=1" -> "/galeria?x=1", "/de" -> "/". */
export function quitarPrefijo(ruta: string): string {
	const idioma = idiomaDeRuta(ruta);
	if (idioma === IDIOMA_PRINCIPAL) return ruta || '/';
	const resto = ruta.slice(idioma.length + 1);
	return resto === '' || resto[0] !== '/' ? '/' + resto : resto;
}

/** The same address in another language: ("/galeria", "no") -> "/no/galeria", ("/", "no") -> "/no". */
export function conPrefijo(ruta: string, idioma: Idioma): string {
	const base = quitarPrefijo(ruta);
	if (idioma === IDIOMA_PRINCIPAL) return base;
	return base === '/' ? `/${idioma}` : base.startsWith('/?') || base.startsWith('/#') ? `/${idioma}${base.slice(1)}` : `/${idioma}${base}`;
}
