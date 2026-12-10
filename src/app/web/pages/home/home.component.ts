import { Component, ChangeDetectionStrategy, ElementRef, ViewChild, afterNextRender } from '@angular/core';
import { ContenidoWebService } from '../../../services/contenido-web.service';
import { TranslateService } from '@ngx-translate/core';
import { ContenidoBaseComponent } from '../../../shared/contenido-base.component';
import { HttpClient } from '@angular/common/http';
import { ImagenesService } from '../../../services/imagenes.service';
import { ContenidoService } from '../../../services/contenido.service';
import { Title, Meta } from '@angular/platform-browser';
import { DisponibilidadService } from '../../../services/disponibilidad.service';
import { ResenasService, Resena } from '../../../services/resenas.service';


@Component({
	selector: 'app-home',
	standalone: false,
	templateUrl: './home.component.html',
	styleUrls: ['./home.component.scss'],
	changeDetection: ChangeDetectionStrategy.Eager,
	host: { ngSkipHydration: 'true' },
})
export class HomeComponent extends ContenidoBaseComponent {
	itemLema = '';
	itemCamaDoble = '';
	itemCamasInd = '';
	itemCuna = '';
	itemApartado1: any;
	itemApartado2: any;
	itemPuntuacion = '';
	precioMinimo: number | null = null;

	resenaResponsiveOptions = [
		{ breakpoint: '1200px', numVisible: 3, numScroll: 1 },
		{ breakpoint: '768px', numVisible: 1, numScroll: 1 },
	];

	bookingReviewsUrl = 'https://www.booking.com/hotel/es/m-amp-h-torremolinos.html?#tab-reviews';

	resenas: Resena[] = [];

	@ViewChild('videoHero') videoHero?: ElementRef<HTMLVideoElement>;
	videoReproduciendo = false;
	private observadorVideo?: IntersectionObserver;

	constructor(
		contenido: ContenidoService,
		contenidoWeb: ContenidoWebService,
		imagenes: ImagenesService,
		translate: TranslateService,
		private titleService: Title,
		private metaService: Meta,
		private disponibilidadService: DisponibilidadService,
		private resenasService: ResenasService
	) {
		super(contenido, contenidoWeb, imagenes, translate, 'home');
		// Browser only: afterNextRender never runs during the server render
		afterNextRender(() => this.iniciarVideoHero());
	}

	/* The hero video gets its source here, in the browser, rather than in the HTML:
	   - the poster (its first frame) is already on screen, so there is no rush, and the
	     video no longer competes with the page's own files while it loads;
	   - a phone gets the 720p file (2.7 MB) and only large screens the 1080p one (5 MB);
	   - nothing is downloaded for visitors who ask for reduced motion or to save data:
	     they keep the poster. */
	private iniciarVideoHero(): void {
		const video = this.videoHero?.nativeElement;
		if (!video) return;

		const conexion = (navigator as any).connection;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		if (conexion?.saveData || /(^|-)2g$/.test(conexion?.effectiveType ?? '')) return;

		const pixelesAncho = (video.clientWidth || window.innerWidth) * (window.devicePixelRatio || 1);
		video.src = `assets/hero/hero-${pixelesAncho > 1300 ? '1080' : '720'}.mp4`;
		// The muted attribute in the template does not always reach the DOM property, and
		// browsers only autoplay muted videos
		video.muted = true;
		this.reproducirVideo(video);

		// Paused while scrolled out of view: it only costs battery and CPU there
		if ('IntersectionObserver' in window) {
			this.observadorVideo = new IntersectionObserver(([entrada]) => {
				if (entrada.isIntersecting) this.reproducirVideo(video);
				else video.pause();
			});
			this.observadorVideo.observe(video);
		}
	}

	private reproducirVideo(video: HTMLVideoElement): void {
		// play() is rejected if the browser blocks autoplay (iOS Low Power Mode, for
		// example): the poster simply stays, which is the intended fallback
		video.play().catch(() => { });
	}

	override ngOnDestroy(): void {
		this.observadorVideo?.disconnect();
		super.ngOnDestroy();
	}

	override async ngOnInit(): Promise<void> {
		await super.ngOnInit();

		this.disponibilidadService.getPrecioMinimo().subscribe({
			next: (data) => { this.precioMinimo = data.precio_minimo; },
			error: () => { this.precioMinimo = null; }
		});

		this.resenasService.getResenas().subscribe({
			next: (data: Resena[]) => { this.resenas = data; },
			error: () => { this.resenas = []; }
		});

		this.titleService.setTitle('M&H Torremolinos');
		this.metaService.updateTag({ name: 'description', content: 'Apartamento turístico en Torremolinos. 5 huéspedes, WiFi gratis, mascotas permitidas, ubicación ideal cerca de la playa.' });
		this.metaService.updateTag({ name: 'robots', content: 'index, follow' });
		this.metaService.updateTag({ name: 'keywords', content: 'apartamento, Torremolinos, vacaciones, Costa del Sol, alquiler turístico' });
		
		this.metaService.updateTag({ property: 'og:title', content: 'M&H Torremolinos - Tu apartamento en la Costa del Sol' });
		this.metaService.updateTag({ property: 'og:description', content: 'Alojamiento ideal en Torremolinos para 5 personas y mascotas. Reserva tu estancia perfecta.' });
		this.metaService.updateTag({ property: 'og:image', content: 'https://www.mhtorremolinos.com/assets/favicon.png' });
		this.metaService.updateTag({ property: 'og:url', content: 'https://www.mhtorremolinos.com' });
		this.metaService.updateTag({ property: 'og:type', content: 'website' });
	}

	/* Some reviews come with "-" or "- -" as the negative text: it is Booking filler, not
	   a comment, but *ngIf accepted it because the string exists. Only text
	   with at least one letter or number is rendered. */
	esTextoReal(texto: string | null | undefined): boolean {
		return !!texto && /[\p{L}\p{N}]/u.test(texto);
	}

	protected actualizarContenido(): void {
		this.itemLema = this.getTexto(1);
		this.itemCamaDoble = this.getTexto(2);
		this.itemCamasInd = this.getTexto(3);
		this.itemCuna = this.getTexto(4);
		this.itemApartado1 = this.getContenido(5);
		this.itemApartado2 = this.getContenido(6);
		this.itemPuntuacion = this.getTexto(11);
	}
}
