import { LOCALE_ID, NgModule, provideZoneChangeDetection } from '@angular/core';
import { BrowserModule, provideClientHydration, withEventReplay, withNoIncrementalHydration } from '@angular/platform-browser';
import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { provideAnimations } from '@angular/platform-browser/animations';
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { provideTranslateService } from '@ngx-translate/core';
import { provideCargadorTraducciones } from './translate-loader';
import { TokenInterceptor } from './interceptors/token.interceptor';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';

@NgModule({
	declarations: [
		AppComponent,
	],
	imports: [
		BrowserModule,
		AppRoutingModule,
		// TranslateModule is gone in @ngx-translate 18: the service is registered with
		// provideTranslateService() in the providers and the pipe is imported where it is used.
		// AppComponent translates nothing, so TranslatePipe is not needed here.
	],
	providers: [
		// With SSR, HttpClient over XHR does not share its responses with the server
		// render and Angular warns about it (NG02801); over fetch, requests made
		// during SSR are transferred to the client and not repeated on hydration. Up to
		// Angular 21 that required withFetch(); in 22 fetch is already the default
		// backend and withFetch() was deprecated, so it is removed and the behaviour is
		// the same. withInterceptorsFromDi() keeps the TokenInterceptor below working.
		provideHttpClient(withInterceptorsFromDi()),
		// Angular 21 no longer provides the Zone.js change detection scheduler by
		// default. It goes here, and not in main.ts, so that the SSR bootstrap gets it
		// too (AppServerModule imports this module); if it were only in main.ts, the
		// server render would not have it. eventCoalescing used to be the
		// ngZoneEventCoalescing option of the BootstrapOptions, now deprecated.
		provideZoneChangeDetection({ eventCoalescing: true }),
		// lang: loads the language; fallbackLang: where missing keys fall back to. In v16
		// defaultLanguage did both at once; in v18 they are two options and, without
		// lang, the server never requests any file and the SSR renders the raw keys.
		provideTranslateService({ lang: 'es', fallbackLang: 'es' }),
		...provideCargadorTraducciones(),
		provideClientHydration(withEventReplay(), withNoIncrementalHydration()),
		provideAnimations(),
		{ provide: HTTP_INTERCEPTORS, useClass: TokenInterceptor, multi: true },
		{ provide: LOCALE_ID, useValue: 'es' },
		// Every field uses the outline appearance (white with a border). Before, each template
		// had to ask for it by hand and the ones that did not kept the green fill.
		{ provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline' } }
	],
	bootstrap: [AppComponent]
})
export class AppModule { }