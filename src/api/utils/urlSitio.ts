import { conPrefijo, esIdioma, IDIOMA_PRINCIPAL } from '../../app/idiomas.js';

/** Address of a page of the site in the guest's language: ("/book", "de") -> "<base>/de/book".
 *  Used for the links in e-mails and for the pages Stripe sends the guest back to. */
export function urlSitio(base: string, ruta: string, idioma: unknown): string {
	return base.replace(/\/+$/, '') + conPrefijo(ruta, esIdioma(idioma) ? idioma : IDIOMA_PRINCIPAL);
}
