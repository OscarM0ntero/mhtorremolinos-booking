import {
	AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, Input, NgZone,
	OnChanges, OnDestroy, PLATFORM_ID
} from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { TranslateService } from '@ngx-translate/core';
import { Resena } from '../../../../../services/resenas.service';

interface Hueco {
	resena: Resena;
	// Copies before and after the real cards make the loop seamless; they are hidden from
	// screen readers so each review is read once
	clon: boolean;
}

/**
 * Guest reviews on the home page, copied from Booking.com. Each card opens the reviews on
 * Booking; the link under the carousel does the same and is the one reachable with the keyboard.
 *
 * Own carousel instead of PrimeNG's: an endless loop (after the last review comes the first,
 * moving forward, without rewinding across the whole list) and an autoplay every 6 s.
 * - The real cards are surrounded by copies of the last and first ones. When the track ends on
 *   a copy, it jumps without animation to the real card in the same place, so nothing moves.
 * - Any change by hand restarts the timer. It pauses while the pointer is over the cards (they
 *   are meant to be read), while a keyboard user is on its buttons, off screen, with the tab
 *   hidden, and does not move on its own with "reduce motion".
 * - Three cards above 1100 px, two down to 769 px, then one; arrows, dots and swiping.
 */
@Component({
	selector: 'app-resenas-carrusel',
	standalone: false,
	templateUrl: './resenas-carrusel.component.html',
	styleUrls: ['./resenas-carrusel.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResenasCarruselComponent implements OnChanges, AfterViewInit, OnDestroy {
	@Input() resenas: Resena[] = [];
	@Input() intervalo = 6000;

	readonly urlBooking = 'https://www.booking.com/hotel/es/m-amp-h-torremolinos.html?#tab-reviews';

	visibles = 3;
	huecos: Hueco[] = [];
	// Position of the first visible card on the track (copies included)
	pos = 0;
	sinTransicion = false;

	private moviendo = false;
	private sobre = false;
	private conFoco = false;
	private visible = false;
	private pestanaOculta = false;
	private movimientoReducido = false;
	private temporizador?: ReturnType<typeof setTimeout>;
	private observador?: IntersectionObserver;
	private inicioToque?: { x: number; y: number };
	private readonly navegador: boolean;
	private formatos = new Map<string, Intl.DateTimeFormat>();
	private paises = new Map<string, Intl.DisplayNames>();
	private readonly alCambiarVisibilidad = () => {
		this.pestanaOculta = this.document.visibilityState === 'hidden';
		this.programar();
	};
	private readonly alRedimensionar = () => {
		const v = this.calcularVisibles();
		if (v !== this.visibles) {
			const activa = this.activa;
			this.visibles = v;
			this.construir(activa);
			this.zone.run(() => this.cdr.markForCheck());
		}
	};

	constructor(
		private translate: TranslateService,
		private host: ElementRef<HTMLElement>,
		private cdr: ChangeDetectorRef,
		private zone: NgZone,
		@Inject(PLATFORM_ID) platformId: object,
		@Inject(DOCUMENT) private document: Document,
	) {
		this.navegador = isPlatformBrowser(platformId);
	}

	/** Index of the first visible review among the real ones. */
	get activa(): number {
		const n = this.resenas.length;
		return n ? (((this.pos - this.copias) % n) + n) % n : 0;
	}

	get desplazamiento(): string {
		return `translateX(${-this.pos * 100 / this.visibles}%)`;
	}

	get enBucle(): boolean {
		return this.resenas.length > this.visibles;
	}

	private get copias(): number {
		return this.enBucle ? this.visibles : 0;
	}

	ngOnChanges(): void {
		this.construir(0);
		this.programar();
	}

	ngAfterViewInit(): void {
		if (!this.navegador) {
			return;
		}
		this.movimientoReducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
		this.visibles = this.calcularVisibles();
		this.construir(0);
		this.cdr.markForCheck();
		this.document.addEventListener('visibilitychange', this.alCambiarVisibilidad);
		this.zone.runOutsideAngular(() => window.addEventListener('resize', this.alRedimensionar, { passive: true }));
		if ('IntersectionObserver' in window) {
			this.observador = new IntersectionObserver(([entrada]) => {
				this.visible = entrada.isIntersecting;
				this.programar();
			}, { threshold: 0.3 });
			this.observador.observe(this.host.nativeElement);
		} else {
			this.visible = true;
			this.programar();
		}
	}

	ngOnDestroy(): void {
		clearTimeout(this.temporizador);
		this.observador?.disconnect();
		if (this.navegador) {
			this.document.removeEventListener('visibilitychange', this.alCambiarVisibilidad);
			window.removeEventListener('resize', this.alRedimensionar);
		}
	}

	siguiente(): void {
		this.mover(this.pos + 1);
	}

	anterior(): void {
		this.mover(this.pos - 1);
	}

	ir(indice: number): void {
		this.mover(this.copias + indice);
	}

	alTerminarTransicion(evento: TransitionEvent): void {
		if (evento.target !== evento.currentTarget || evento.propertyName !== 'transform') {
			return;
		}
		this.moviendo = false;
		const n = this.resenas.length;
		// On a copy: jump, without animation, to the real card that looks the same
		if (this.enBucle && (this.pos >= this.copias + n || this.pos < this.copias)) {
			this.sinTransicion = true;
			this.pos += this.pos < this.copias ? n : -n;
			this.cdr.detectChanges();
			// Read the layout so the jump is painted before the transition comes back
			void (evento.currentTarget as HTMLElement).offsetWidth;
			this.sinTransicion = false;
			this.cdr.markForCheck();
		}
	}

	alEntrar(): void {
		this.sobre = true;
		this.programar();
	}

	alSalir(): void {
		this.sobre = false;
		this.programar();
	}

	alRecibirFoco(evento: FocusEvent): void {
		if ((evento.target as HTMLElement | null)?.matches?.(':focus-visible')) {
			this.conFoco = true;
			this.programar();
		}
	}

	alPerderFoco(evento: FocusEvent): void {
		if (!this.host.nativeElement.contains(evento.relatedTarget as Node | null)) {
			this.conFoco = false;
			this.programar();
		}
	}

	alPulsarTecla(evento: KeyboardEvent): void {
		if (evento.key === 'ArrowRight') {
			evento.preventDefault();
			this.siguiente();
		} else if (evento.key === 'ArrowLeft') {
			evento.preventDefault();
			this.anterior();
		}
	}

	alEmpezarToque(evento: TouchEvent): void {
		const t = evento.touches[0];
		this.inicioToque = { x: t.clientX, y: t.clientY };
	}

	alTerminarToque(evento: TouchEvent): void {
		if (!this.inicioToque) {
			return;
		}
		const t = evento.changedTouches[0];
		const dx = t.clientX - this.inicioToque.x;
		const dy = t.clientY - this.inicioToque.y;
		this.inicioToque = undefined;
		if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
			if (dx < 0) {
				this.siguiente();
			} else {
				this.anterior();
			}
		}
	}

	/* Some reviews come with "-" or "- -" as the negative text: it is Booking filler, not
	   a comment. Only text with at least one letter or number is rendered. */
	esTextoReal(texto: string | null | undefined): boolean {
		return !!texto && /[\p{L}\p{N}]/u.test(texto);
	}

	/* The country comes from Booking in English ("United Kingdom"). It is named in the
	   visitor's language from its ISO code, falling back to the stored name. */
	nombrePais(r: Resena): string {
		try {
			const idioma = this.idiomaIntl();
			let nombres = this.paises.get(idioma);
			if (!nombres) {
				nombres = new Intl.DisplayNames(idioma, { type: 'region' });
				this.paises.set(idioma, nombres);
			}
			return (r.iso && nombres.of(r.iso.toUpperCase())) || r.pais;
		} catch {
			return r.pais;
		}
	}

	/* The date of the stay is stored as Booking writes it in English ("14 July 2025"). It is
	   shown as month and year in the visitor's language, or not at all if it cannot be read. */
	fechaEstancia(texto: string | null | undefined): string {
		if (!texto) return '';
		const fecha = new Date(texto);
		if (isNaN(fecha.getTime())) return '';
		const idioma = this.idiomaIntl();
		let formato = this.formatos.get(idioma);
		if (!formato) {
			formato = new Intl.DateTimeFormat(idioma, { month: 'long', year: 'numeric' });
			this.formatos.set(idioma, formato);
		}
		return formato.format(fecha);
	}

	private mover(destino: number): void {
		if (!this.enBucle || this.moviendo) {
			return;
		}
		this.pos = destino;
		this.moviendo = true;
		this.cdr.markForCheck();
		// A change by hand restarts the count, so the review just chosen gets its full time
		this.programar();
		// Safety net in case transitionend does not arrive (tab in the background)
		setTimeout(() => { this.moviendo = false; }, 800);
	}

	private construir(activa: number): void {
		const n = this.resenas.length;
		const c = this.copias;
		this.huecos = [
			...this.resenas.slice(n - c).map(resena => ({ resena, clon: true })),
			...this.resenas.map(resena => ({ resena, clon: false })),
			...this.resenas.slice(0, c).map(resena => ({ resena, clon: true })),
		];
		this.pos = c + (n ? activa % n : 0);
		this.moviendo = false;
	}

	private calcularVisibles(): number {
		const ancho = window.innerWidth;
		return ancho > 1100 ? 3 : ancho > 768 ? 2 : 1;
	}

	private programar(): void {
		clearTimeout(this.temporizador);
		this.temporizador = undefined;
		if (!this.navegador || !this.enBucle || this.movimientoReducido || !this.visible || this.pestanaOculta
			|| this.sobre || this.conFoco) {
			return;
		}
		this.zone.runOutsideAngular(() => {
			this.temporizador = setTimeout(() => this.zone.run(() => this.siguiente()), this.intervalo);
		});
	}

	// Norwegian is 'no' in the app; Intl knows it as 'nb'
	private idiomaIntl(): string {
		const idioma = this.translate.currentLang() || 'es';
		return idioma === 'no' ? 'nb' : idioma;
	}
}
