import { platformBrowser } from '@angular/platform-browser';
import { AppModule } from './app/app.module';
import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';

// Since Angular 21 the Zone.js change detection scheduler is no longer the
// default. It is requested with provideZoneChangeDetection(), and it is in AppModule's providers
// and not here so that both bootstraps get it: the browser one and the SSR one, which
// goes through AppServerModule. The eventCoalescing previously passed as
// ngZoneEventCoalescing in the BootstrapOptions is now one of its options.
platformBrowser().bootstrapModule(AppModule)
	.catch(err => console.error(err));

// Set the locale data to Spain
registerLocaleData(localeEs, 'es');
