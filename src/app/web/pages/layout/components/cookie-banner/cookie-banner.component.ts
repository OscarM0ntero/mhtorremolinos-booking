// Cookie notice. Shown until the visitor decides.
//
// Accept and Reject have the same visual weight and cost the same (one click): the Spanish DPA (AEPD)
// requires rejecting to be as easy as accepting, and forbids walls that force acceptance
// to use the site. That is why neither navigation nor scrolling is blocked.
import { Component, OnInit, Inject, PLATFORM_ID, ChangeDetectionStrategy } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ConsentimientoService } from '../../../../../services/consentimiento.service';
import { IdiomaService } from '../../../../../services/idioma.service';

@Component({
	selector: 'app-cookie-banner',
	standalone: false,
	templateUrl: './cookie-banner.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './cookie-banner.component.scss'
})
export class CookieBannerComponent implements OnInit {
	visible = false;

	constructor(
		private consentimiento: ConsentimientoService,
		public idioma: IdiomaService,
		@Inject(PLATFORM_ID) private platformId: Object
	) { }

	ngOnInit(): void {
		// The server cannot read localStorage, so it does not know whether the visitor already decided: if it rendered
		// the notice, it would send it in the HTML to someone who had already accepted. The client decides.
		if (!isPlatformBrowser(this.platformId)) return;
		this.consentimiento.decision$.subscribe(d => this.visible = d === null);
	}

	aceptar(): void {
		this.consentimiento.aceptar();
	}

	rechazar(): void {
		this.consentimiento.rechazar();
	}
}
