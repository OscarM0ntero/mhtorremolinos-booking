import { NgModule } from '@angular/core';
import { RouterModule, Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { IDIOMA_PRINCIPAL, esIdioma } from './idiomas';

/* Optional language prefix: "/no/galeria" consumes "no" and hands "galeria" to the web module,
   "/galeria" (Spanish) consumes nothing. One route for every language, so moving from one
   language to another keeps the same lazy module and the same layout instance. */
export function prefijoIdioma(segmentos: UrlSegment[]): UrlMatchResult {
	const primero = segmentos[0]?.path;
	if (esIdioma(primero) && primero !== IDIOMA_PRINCIPAL) {
		return { consumed: [segmentos[0]], posParams: { idioma: segmentos[0] } };
	}
	return { consumed: [] };
}

const routes: Routes = [
	{
		matcher: prefijoIdioma,
		loadChildren: () => import('./web/web.module').then(m => m.WebModule) // Load the web module, which handles every route of the site
	}
];

@NgModule({
	imports: [
		// Scrolling options so that links can scroll to a section of a page
		RouterModule.forRoot(routes, {
			anchorScrolling: 'enabled',
			scrollPositionRestoration: 'enabled'
		})
	],
	exports: [RouterModule]
})
export class AppRoutingModule { }
