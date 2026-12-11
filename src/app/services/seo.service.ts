import { Injectable, DOCUMENT, inject } from '@angular/core';
import { Title, Meta } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { filter, merge, take } from 'rxjs';
import { IDIOMAS, IDIOMA_PRINCIPAL, conPrefijo, quitarPrefijo } from '../idiomas';

/** Public address of the site; canonical and og:url are built from it. */
export const URL_SITIO = 'https://www.mhtorremolinos.com';

/* Key of the texts in SEO.<key> of the translation files, set as `data: { seo: ... }` on each
   route. PRIVADA marks pages that search engines should not index (login, admin, the page
   of a booking opened from its e-mail link). */
export type PaginaSeo = 'HOME' | 'APARTMENT' | 'GALLERY' | 'LOCATION' | 'BOOKING' | 'CONTACT' | 'LEGAL'
	| 'FAQ' | 'NOT_FOUND' | 'PRIVADA';

const LOCALES_OG: Record<string, string> = { es: 'es_ES', en: 'en_GB', de: 'de_DE', no: 'nb_NO' };

/* Title, description, canonical URL and social preview of every page. Until now every route
   had the home's title and description and a canonical pointing at the home, so Google could
   treat the apartment, gallery or location pages as copies of the home. It runs on the server
   too, so the HTML that crawlers get already carries the right tags.
   Provided in WebModule and not in root: that lazy module has its own TranslateService (see
   web.module.ts), the one whose language the visitor changes. */
@Injectable()
export class SeoService {
	private router = inject(Router);
	private translate = inject(TranslateService);
	private title = inject(Title);
	private meta = inject(Meta);
	private document = inject(DOCUMENT);
	private iniciado = false;
	private vuelta = 0;

	iniciar(): void {
		if (this.iniciado) return;
		this.iniciado = true;
		merge(
			this.router.events.pipe(filter(e => e instanceof NavigationEnd)),
			this.translate.onLangChange,
		).subscribe(() => this.actualizar());
	}

	private actualizar(): void {
		const pagina = this.paginaActual();
		const idioma = this.translate.currentLang() || 'es';
		this.document.documentElement.lang = idioma;

		const privada = pagina === 'PRIVADA' || pagina === 'NOT_FOUND';
		this.meta.updateTag({ name: 'robots', content: privada ? 'noindex, follow' : 'index, follow' });

		if (pagina === 'PRIVADA') {
			this.vuelta++;
			this.title.setTitle('M&H Torremolinos');
			this.meta.removeTag('name="description"');
		} else {
			// get() and not instant(): it waits for the language file if it is still loading
			const claves = [`SEO.${pagina}.TITLE`, `SEO.${pagina}.DESCRIPTION`];
			const vuelta = ++this.vuelta;
			this.translate.get(claves).pipe(take(1)).subscribe(textos => {
				if (vuelta !== this.vuelta) return; // a later navigation already took over
				const titulo = textos[claves[0]];
				const descripcion = textos[claves[1]];
				this.title.setTitle(titulo);
				this.meta.updateTag({ name: 'description', content: descripcion });
				this.meta.updateTag({ property: 'og:title', content: titulo });
				this.meta.updateTag({ property: 'og:description', content: descripcion });
				this.meta.updateTag({ name: 'twitter:title', content: titulo });
				this.meta.updateTag({ name: 'twitter:description', content: descripcion });
			});
		}
		this.meta.updateTag({ property: 'og:locale', content: LOCALES_OG[idioma] ?? 'es_ES' });

		// Neither the 404 nor the private pages get a canonical URL: they are not pages to list,
		// and the address of a booking carries its access token.
		const canonica = privada ? null : URL_SITIO + this.rutaLimpia();
		this.ponerCanonica(canonica);
		if (canonica) this.meta.updateTag({ property: 'og:url', content: canonica });
		else this.meta.removeTag('property="og:url"');
		this.ponerAlternativas(privada ? null : quitarPrefijo(this.rutaLimpia()));
	}

	/* hreflang: tells search engines that "/galeria", "/en/galeria", "/de/galeria" and
	   "/no/galeria" are the same page in four languages, so each searcher is shown theirs.
	   x-default is the Spanish address, the one the server sends on by browser language. */
	private ponerAlternativas(ruta: string | null): void {
		this.document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach(e => e.remove());
		if (!ruta) return;
		const enlaces: [string, string][] = IDIOMAS.map(i => [i, URL_SITIO + conPrefijo(ruta, i)]);
		enlaces.push(['x-default', URL_SITIO + conPrefijo(ruta, IDIOMA_PRINCIPAL)]);
		for (const [hreflang, href] of enlaces) {
			const enlace = this.document.createElement('link');
			enlace.setAttribute('rel', 'alternate');
			enlace.setAttribute('hreflang', hreflang);
			enlace.setAttribute('href', href);
			this.document.head.appendChild(enlace);
		}
	}

	// Deepest route with a `seo` value; routes without one inherit their parent's
	private paginaActual(): PaginaSeo {
		let ruta: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
		let pagina: PaginaSeo = 'HOME';
		while (ruta) {
			if (ruta.data['seo']) pagina = ruta.data['seo'];
			ruta = ruta.firstChild;
		}
		return pagina;
	}

	// Path without query string or fragment: "/galeria?x=1#y" -> "/galeria", home -> "/"
	private rutaLimpia(): string {
		const ruta = this.router.url.split(/[?#]/)[0];
		return ruta === '' ? '/' : ruta;
	}

	private ponerCanonica(href: string | null): void {
		let enlace = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
		if (!href) {
			enlace?.remove();
			return;
		}
		if (!enlace) {
			enlace = this.document.createElement('link');
			enlace.setAttribute('rel', 'canonical');
			this.document.head.appendChild(enlace);
		}
		enlace.setAttribute('href', href);
	}
}
