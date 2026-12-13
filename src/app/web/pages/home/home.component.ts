import { Component, ChangeDetectionStrategy, ElementRef, PLATFORM_ID, TransferState, ViewChild, afterNextRender, inject, makeStateKey } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { ContenidoWebService } from '../../../services/contenido-web.service';
import { TranslateService } from '@ngx-translate/core';
import { ContenidoBaseComponent } from '../../../shared/contenido-base.component';
import { HttpClient } from '@angular/common/http';
import { ImagenesService } from '../../../services/imagenes.service';
import { ContenidoService } from '../../../services/contenido.service';
import { DisponibilidadService } from '../../../services/disponibilidad.service';
import { ResenasService, Resena } from '../../../services/resenas.service';
import { IdiomaService } from '../../../services/idioma.service';

/** Texts of the hero, as the server painted them */
interface TextosHero { titular: string; subtitular: string; notaBooking: string; precioMinimo: number | null }
const TEXTOS_HERO = makeStateKey<TextosHero>('textos-hero');

@Component({
	selector: 'app-home',
	standalone: false,
	templateUrl: './home.component.html',
	styleUrls: ['./home.component.scss', './hero.scss'],
	changeDetection: ChangeDetectionStrategy.Eager,
	host: { ngSkipHydration: 'true' },
})
export class HomeComponent extends ContenidoBaseComponent {
	titular = '';
	subtitular = '';
	notaBooking = '';
	itemCamaDoble = '';
	itemCamasInd = '';
	itemCuna = '';
	itemApartado1: any;
	itemApartado2: any;
	itemPuntuacion = '';
	precioMinimo: number | null = null;

	resenas: Resena[] = [];

	@ViewChild('videoHero') videoHero?: ElementRef<HTMLVideoElement>;
	videoReproduciendo = false;
	private observadorVideo?: IntersectionObserver;

	constructor(
		contenido: ContenidoService,
		contenidoWeb: ContenidoWebService,
		imagenes: ImagenesService,
		translate: TranslateService,
		private disponibilidadService: DisponibilidadService,
		private resenasService: ResenasService,
		public idioma: IdiomaService
	) {
		super(contenido, contenidoWeb, imagenes, translate, 'home');
		this.conservarTextosHero();
		// Browser only: afterNextRender never runs during the server render
		afterNextRender(() => this.iniciarVideoHero());
	}

	/* This component skips hydration, so the browser builds it again on start-up and its texts
	   only come back once the content has been read: the headline vanished for a moment and the
	   button jumped. The server leaves the hero's texts in the page and the browser starts with
	   them already in place. Used once: later visits to the home page may be in another language. */
	private conservarTextosHero(): void {
		const estado = inject(TransferState);
		if (isPlatformServer(inject(PLATFORM_ID))) {
			estado.onSerialize(TEXTOS_HERO, () => ({
				titular: this.titular, subtitular: this.subtitular,
				notaBooking: this.notaBooking, precioMinimo: this.precioMinimo
			}));
			return;
		}
		const textos = estado.get(TEXTOS_HERO, null);
		if (textos) Object.assign(this, textos);
		estado.remove(TEXTOS_HERO);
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

	}

	protected actualizarContenido(): void {
		// "Apartment with a pool, 700 m from the beach · 3 bedrooms · 5 guests and a baby": the
		// first part goes right under the slogan of the hero and the rest on the next line. "700 m"
		// never splits
		const [titular, ...resto] = this.getTexto(1).split(' · ');
		this.titular = titular.replace(/(\d) (?=m\b)/g, '$1\u00a0');
		this.subtitular = resto.join(' · ');
		this.itemCamaDoble = this.getTexto(2);
		this.itemCamasInd = this.getTexto(3);
		this.itemCuna = this.getTexto(4);
		this.itemApartado1 = this.getContenido(5);
		this.itemApartado2 = this.getContenido(6);
		this.itemPuntuacion = this.getTexto(11);
		// The score of the box further down, so there is a single place to update it
		this.notaBooking = this.itemPuntuacion.match(/>\s*(\d{1,2}(?:[.,]\d)?)\s*</)?.[1] ?? '';
	}
}
