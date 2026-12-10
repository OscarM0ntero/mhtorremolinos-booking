import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { COOKIE_IDIOMA, IDIOMA_PRINCIPAL, Idioma, conPrefijo, esIdioma } from '../idiomas';

/* The language of the page comes from its address ("/de/galeria" is German). This service
   applies it to the translations and builds language-aware links. Provided in WebModule,
   whose TranslateService is the one the pages use (see web.module.ts). */
@Injectable()
export class IdiomaService {
	private router = inject(Router);
	private translate = inject(TranslateService);
	private document = inject(DOCUMENT);
	private navegador = isPlatformBrowser(inject(PLATFORM_ID));

	readonly actual = signal<Idioma>(IDIOMA_PRINCIPAL);

	/** Called by the layout with the language of the current address. */
	aplicar(idioma: Idioma): void {
		this.actual.set(idioma);
		if (this.translate.currentLang() !== idioma) this.translate.use(idioma);
	}

	/** An absolute path in the current language: "/legal" -> "/de/legal". */
	ruta(ruta: string): string {
		return conPrefijo(ruta, this.actual());
	}

	/** Language selector: remembers the choice and opens the same page in that language. */
	cambiar(idioma: Idioma): void {
		this.recordar(idioma);
		this.router.navigateByUrl(conPrefijo(this.router.url, idioma));
	}

	/** Cookie read by the server to decide where "/" and the other Spanish addresses send a visitor. */
	recordar(idioma: Idioma): void {
		if (!this.navegador) return;
		const segura = this.document.location?.protocol === 'https:' ? '; Secure' : '';
		this.document.cookie = `${COOKIE_IDIOMA}=${idioma}; Path=/; Max-Age=31536000; SameSite=Lax${segura}`;
	}

	/** Language remembered in the cookie, if any. */
	recordado(): Idioma | null {
		if (!this.navegador) return null;
		const valor = this.document.cookie.split('; ').find(c => c.startsWith(COOKIE_IDIOMA + '='))?.split('=')[1];
		return esIdioma(valor) ? valor : null;
	}
}
