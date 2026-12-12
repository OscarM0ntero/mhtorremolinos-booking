import { ViewportScroller } from '@angular/common';
import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ContenidoBaseComponent } from '../../../shared/contenido-base.component';
import { TranslateService } from '@ngx-translate/core';
import { ContenidoWebService } from '../../../services/contenido-web.service';
import { ContenidoService } from '../../../services/contenido.service';
import { ImagenesService } from '../../../services/imagenes.service';

@Component({
	selector: 'app-legal',
	standalone: false,
	templateUrl: './legal.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './legal.component.scss'
})
export class LegalComponent extends ContenidoBaseComponent {
	// In page order. The id is the fragment of the address: #privacy, #cookies and #booking are
	// linked from the footer, the cookie notice and the booking form
	secciones: { id: string; titulo: string; texto: string }[] = [];

	constructor(
		contenido: ContenidoService,
		contenidoWeb: ContenidoWebService,
		imagenes: ImagenesService,
		translate: TranslateService,
		private route: ActivatedRoute,
		private viewportScroller: ViewportScroller
	) {
		super(contenido, contenidoWeb, imagenes, translate, 'legal');
		// A link to the section already in the address is scrolled by the router alone, which
		// left its title under the fixed bar (same gap as scroll-margin-top in styles.scss)
		this.viewportScroller.setOffset(() =>
			[0, (document.querySelector<HTMLElement>('.navbar-container')?.offsetHeight ?? 0) + 20]);
	}

	protected actualizarContenido(): void {
		this.secciones = [
			{ id: 'notice', ...this.getContenido(20) },
			{ id: 'privacy', ...this.getContenido(21) },
			{ id: 'cookies', ...this.getContenido(22) },
			{ id: 'booking', ...this.getContenido(23) },
			{ id: 'property', ...this.getContenido(24) },
			{ id: 'law', ...this.getContenido(25) },
		].filter(s => s.titulo);
	}

	override async ngOnInit(): Promise<void> {
		await super.ngOnInit();

		this.route.fragment.subscribe(fragment => {
			if (fragment) {
				setTimeout(() => {
					const element = document.getElementById(fragment);
					if (element) {
						element.scrollIntoView({ behavior: 'smooth', block: 'start' });
					}
				}, 100);
			}
		});
	}

}
