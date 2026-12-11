import {
	AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, Input, NgZone,
	OnChanges, OnDestroy, PLATFORM_ID
} from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';

export interface FotoSlider {
	src: string;
	srcset?: string;
	alt?: string;
}

/**
 * Photo slider of the apartment page. It replaces PrimeNG's Galleria, which swapped photos with
 * no transition and did not restart its timer when the visitor moved to another photo, so a
 * photo picked by hand could change a moment later.
 *
 * - Photos cross-fade.
 * - Any change, by hand or automatic, restarts the timer. Moving the pointer over it does not:
 *   the photos keep changing, so a pointer resting on the photo does not stop the slideshow.
 * - It pauses while a keyboard user is on its buttons, while it is off screen or the tab is
 *   hidden, and with the pause button. With "reduce motion" it does not move on its own at all.
 * - Arrows, dots, the keyboard's left and right keys and a swipe on touch screens.
 * - Only the photo on show and the next one are downloaded; the rest wait their turn.
 */
@Component({
	selector: 'app-slider-fotos',
	standalone: false,
	templateUrl: './slider-fotos.component.html',
	styleUrl: './slider-fotos.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SliderFotosComponent implements OnChanges, AfterViewInit, OnDestroy {
	@Input() fotos: FotoSlider[] = [];
	// Milliseconds each photo stays on screen
	@Input() intervalo = 6000;
	// The first slider of the page is near the top: its first photo loads at once
	@Input() prioritario = false;
	@Input() etiqueta = '';

	activa = 0;
	// Photos whose <img> is already in the page (the one on show and the next)
	cargadas = new Set<number>([0, 1]);
	pausadoPorUsuario = false;

	private conFoco = false;
	private visible = false;
	private pestanaOculta = false;
	private movimientoReducido = false;
	private temporizador?: ReturnType<typeof setTimeout>;
	private observador?: IntersectionObserver;
	private inicioToque?: { x: number; y: number };
	private readonly navegador: boolean;
	private readonly alCambiarVisibilidad = () => {
		this.pestanaOculta = this.document.visibilityState === 'hidden';
		this.programar();
	};

	constructor(
		private host: ElementRef<HTMLElement>,
		private cdr: ChangeDetectorRef,
		private zone: NgZone,
		@Inject(PLATFORM_ID) platformId: object,
		@Inject(DOCUMENT) private document: Document,
	) {
		this.navegador = isPlatformBrowser(platformId);
	}

	ngOnChanges(): void {
		if (this.activa >= this.fotos.length) {
			this.activa = 0;
		}
		this.marcarCargadas();
		this.programar();
	}

	ngAfterViewInit(): void {
		if (!this.navegador) {
			return;
		}
		this.movimientoReducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
		this.document.addEventListener('visibilitychange', this.alCambiarVisibilidad);
		if ('IntersectionObserver' in window) {
			this.observador = new IntersectionObserver(([entrada]) => {
				this.visible = entrada.isIntersecting;
				this.programar();
			}, { threshold: 0.4 });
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
		}
	}

	get enMarcha(): boolean {
		return this.fotos.length > 1 && !this.pausadoPorUsuario && !this.movimientoReducido;
	}

	ir(indice: number): void {
		const total = this.fotos.length;
		if (total < 2) {
			return;
		}
		this.activa = (indice + total) % total;
		this.marcarCargadas();
		this.cdr.markForCheck();
		// A change by hand restarts the count, so the photo just chosen gets its full time
		this.programar();
	}

	siguiente(): void {
		this.ir(this.activa + 1);
	}

	anterior(): void {
		this.ir(this.activa - 1);
	}

	alternarPausa(): void {
		this.pausadoPorUsuario = !this.pausadoPorUsuario;
		this.programar();
	}

	alRecibirFoco(evento: FocusEvent): void {
		// Only keyboard focus pauses it. A mouse click on an arrow also focuses the button, and
		// that must not stop the slideshow until the visitor clicks somewhere else.
		const destino = evento.target as HTMLElement | null;
		if (destino?.matches?.(':focus-visible')) {
			this.conFoco = true;
			this.programar();
		}
	}

	alPerderFoco(evento: FocusEvent): void {
		// Focus moving between the slider's own buttons does not count as leaving it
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
		// A mostly horizontal swipe of at least 40 px; a vertical one is the page scrolling
		if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
			if (dx < 0) {
				this.siguiente();
			} else {
				this.anterior();
			}
		}
	}

	private marcarCargadas(): void {
		const total = this.fotos.length;
		if (!total) {
			return;
		}
		this.cargadas.add(this.activa);
		this.cargadas.add((this.activa + 1) % total);
	}

	private programar(): void {
		clearTimeout(this.temporizador);
		this.temporizador = undefined;
		if (!this.navegador || !this.enMarcha || !this.visible || this.pestanaOculta || this.conFoco) {
			return;
		}
		// The timer runs outside Angular so it does not keep the app "unstable"; the change
		// itself comes back in to update the view.
		this.zone.runOutsideAngular(() => {
			this.temporizador = setTimeout(() => this.zone.run(() => this.siguiente()), this.intervalo);
		});
	}
}
