import { PLATFORM_ID, Provider, StateKey, TransferState, inject, makeStateKey } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { TranslateLoader, TranslationObject, provideTranslateLoader } from '@ngx-translate/core';
import { TRANSLATE_HTTP_LOADER_CONFIG, TranslateHttpLoader } from '@ngx-translate/http-loader';
import { Observable, of, tap } from 'rxjs';
import { obtenerLectorTraducciones } from './traducciones-ssr';

// Translation .json files have no hash in their name, unlike the bundles, so
// once cached the browser reuses them without asking again and no new
// translation arrives. Worse: with 'es' as the fallback language, missing keys silently
// fall back to Spanish instead of failing visibly, so the problem goes unnoticed.
//
// The server's no-cache header only helps whoever downloads the file from
// now on; it does not affect anyone who already has it stored with the old expiry. That is why the
// URL is versioned: when VERSION_TRADUCCIONES changes the path is different, nobody has an
// earlier copy of it and everyone downloads it again.
//
// BUMP THIS NUMBER EVERY TIME THE LANGUAGE FILES CHANGE.
const VERSION_TRADUCCIONES = '2';

function claveTransferencia(idioma: string): StateKey<TranslationObject> {
	return makeStateKey<TranslationObject>(`i18n-${idioma}`);
}

/**
 * Server-side loading. Reads the files from disk (without going to the network) and puts them in the
 * TransferState, which travels inside the HTML: on hydration the browser already has the translations
 * of the default language and there is no moment where the raw keys are visible.
 */
class TraduccionesDeDisco implements TranslateLoader {
	constructor(
		private transferState: TransferState,
		private respaldoPorRed: TranslateLoader
	) { }

	getTranslation(idioma: string): Observable<TranslationObject> {
		const lector = obtenerLectorTraducciones();
		const traducciones = lector?.(idioma) as TranslationObject | null | undefined;

		if (!traducciones) {
			// With no reader registered, or with an unreadable file, the page is not left
			// untranslated: they are fetched over the network as before. It is slow, but it is the last
			// resort and should not happen when starting from src/server.ts.
			console.warn(`[SSR] No translations on disk for "${idioma}"; fetching them over the network.`);
			return this.respaldoPorRed.getTranslation(idioma).pipe(
				tap(cargadas => this.transferState.set(claveTransferencia(idioma), cargadas))
			);
		}

		this.transferState.set(claveTransferencia(idioma), traducciones);
		return of(traducciones);
	}
}

/**
 * Browser-side loading. If the language is already in the HTML (the one the SSR rendered) it is used as is,
 * synchronously; any other one —the visitor switches language, or their browser uses another—
 * is downloaded from /assets/i18n/ as usual.
 */
class TraduccionesDelNavegador implements TranslateLoader {
	constructor(
		private transferState: TransferState,
		private porRed: TranslateLoader
	) { }

	getTranslation(idioma: string): Observable<TranslationObject> {
		const clave = claveTransferencia(idioma);
		if (this.transferState.hasKey(clave)) {
			// The key is not deleted: there are two TranslateService instances (AppModule's and WebModule's)
			// and either of them can ask for the same language.
			return of(this.transferState.get(clave, {} as TranslationObject));
		}
		return this.porRed.getTranslation(idioma);
	}
}

/**
 * Providers of the translation loader.
 *
 * In @ngx-translate 18 there is no factory with `deps` any more: the TranslateLoader is registered with
 * provideTranslateLoader() and TranslateHttpLoader is not built with arguments
 * (`new TranslateHttpLoader(http, prefix, suffix)`), but instantiated through injection, and it
 * reads its configuration from the TRANSLATE_HTTP_LOADER_CONFIG token. Since the prefix depends on the
 * platform, that token is provided with useFactory instead of the library's
 * provideTranslateHttpLoader(), which only accepts a fixed value.
 */
export function provideCargadorTraducciones(): Provider[] {
	return [
		{
			provide: TRANSLATE_HTTP_LOADER_CONFIG,
			useFactory: () => {
				// On the server this is only the fallback of TraduccionesDeDisco: if it is ever
				// used there is no relative origin to resolve, so the path has to be absolute.
				const enServidor = isPlatformServer(inject(PLATFORM_ID));

				return {
					resources: [{
						prefix: enServidor
							? 'https://www.mhtorremolinos.com/assets/i18n/'
							: '/assets/i18n/',
						suffix: `.json?v=${VERSION_TRADUCCIONES}`,
					}],
					enforceLoading: false,
					useHttpBackend: false,
					// v18 changed the default behaviour: a 404 now returns {} with
					// a console.warn, so the page is left half-translated without
					// anything failing. failOnError keeps the v16 behaviour: if the language
					// file is missing, loading fails visibly.
					failOnError: true,
				};
			},
		},
		provideTranslateLoader(() => {
			const transferState = inject(TransferState);
			const enServidor = isPlatformServer(inject(PLATFORM_ID));
			// The TranslateHttpLoader constructor calls inject() internally, and this factory
			// runs in an injection context, so it can be instantiated here without arguments.
			const porRed = new TranslateHttpLoader();

			return enServidor
				? new TraduccionesDeDisco(transferState, porRed)
				: new TraduccionesDelNavegador(transferState, porRed);
		}),
	];
}
