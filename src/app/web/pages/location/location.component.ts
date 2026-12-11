import { Component, ChangeDetectionStrategy, ElementRef, ViewChild, afterNextRender, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ContenidoBaseComponent } from '../../../shared/contenido-base.component';
import { ContenidoService } from '../../../services/contenido.service';
import { TranslateService } from '@ngx-translate/core';
import { ImagenesService } from '../../../services/imagenes.service';
import { ContenidoWebService } from '../../../services/contenido-web.service';

// Oscar's Google My Maps map of the neighbourhood
const ID_MAPA = '12V03WS6KgCsFfTmgcsLeh9rgSujDOlk';

@Component({
	selector: 'app-location',
	standalone: false,
	templateUrl: './location.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './location.component.scss'
})
export class LocationComponent extends ContenidoBaseComponent {

	itemUbicacion: any;

	@ViewChild('mapa') private cajaMapa?: ElementRef<HTMLElement>;

	// Set when the map has to be inserted; until then there is no iframe at all
	urlMapa = signal<SafeResourceUrl | null>(null);
	mapaCargado = signal(false);
	readonly enlaceMapa = `https://www.google.com/maps/d/viewer?mid=${ID_MAPA}`;

	private observadorMapa?: IntersectionObserver;

	constructor(
		contenido: ContenidoService,
		contenidoWeb: ContenidoWebService,
		imagenes: ImagenesService,
		translate: TranslateService,
		private sanitizer: DomSanitizer,
	) {
		super(contenido, contenidoWeb, imagenes, translate, 'location');
		// Browser only: afterNextRender never runs during the server render
		afterNextRender(() => this.prepararMapa());
	}

	protected actualizarContenido(): void {
		this.itemUbicacion = this.getContenido(19);
	}

	/**
	 * The map goes in once the page has finished loading and its box is on screen or within
	 * 300px of it, at a moment the browser is idle. So it no longer competes with the text,
	 * the fonts and the scripts of the page, and a visitor who never reaches it never pays for it.
	 */
	private prepararMapa(): void {
		const caja = this.cajaMapa?.nativeElement;
		if (!caja || !('IntersectionObserver' in window)) {
			this.mostrarMapa();
			return;
		}
		const observar = () => {
			this.observadorMapa = new IntersectionObserver(([entrada]) => {
				if (!entrada.isIntersecting) return;
				this.observadorMapa?.disconnect();
				const cuandoLibre = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
				cuandoLibre(() => this.mostrarMapa(), { timeout: 1500 });
			}, { rootMargin: '300px 0px' });
			this.observadorMapa.observe(caja);
		};
		if (document.readyState === 'complete') {
			observar();
		} else {
			window.addEventListener('load', observar, { once: true });
		}
	}

	private mostrarMapa(): void {
		if (this.urlMapa()) return;
		// The map's controls in the visitor's language (Norwegian is "no" in Google too)
		const idioma = this.translate.currentLang() || 'es';
		const url = `https://www.google.com/maps/d/embed?mid=${ID_MAPA}&hl=${idioma}&ehbc=2E312F`;
		this.urlMapa.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
	}

	override ngOnDestroy(): void {
		this.observadorMapa?.disconnect();
		super.ngOnDestroy();
	}

}
