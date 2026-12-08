import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

const routes: Routes = [
	{
		path: '',
		loadChildren: () => import('./web/web.module').then(m => m.WebModule) // Load the web module, which handles every route of the site
	},
	{
		path: '**',
		redirectTo: ''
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
