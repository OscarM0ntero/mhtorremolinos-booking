import {
	AfterViewInit, Component, ElementRef, NgZone, OnDestroy, OnInit, ViewEncapsulation, ChangeDetectionStrategy, ViewChild
} from '@angular/core';
import { NgForm } from '@angular/forms';
import { isPlatformBrowser } from '@angular/common';
import { Inject, PLATFORM_ID } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { DisponibilidadService } from '../../../../../services/disponibilidad.service';
import {
	DateRange, DefaultMatCalendarRangeStrategy, MAT_DATE_RANGE_SELECTION_STRATEGY, MatCalendar, MatCalendarCellClassFunction
} from '@angular/material/datepicker';
import { DateAdapter, ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { LoaderService } from '../../../../../services/loader.service';
import { PagoCompletadoComponent } from './dialogs/pago-completado.component';
import { environment } from '../../../../../../environments/environment';
import { LayoutComponent } from '../../../layout/layout.component';
import { prefijoPorIdioma, separarPrefijo } from '../../../../../shared/paises-telefono';
import { CodigoValido, ReservasService } from '../../../../../services/reservas.service';
import { ConfiguracionService } from '../../../../../services/configuracion.service';
import { IdiomaService } from '../../../../../services/idioma.service';
import { AnaliticaService } from '../../../../../services/analitica.service';
import { MAX_HUESPEDES } from '../../../../../shared/capacidad';

@Component({
	selector: 'app-disponibilidad',
	standalone: false,
	templateUrl: './disponibilidad.component.html',
	styleUrls: ['./disponibilidad.component.scss', './ocupantes.scss', './codigo.scss'],
	changeDetection: ChangeDetectionStrategy.Eager,
	encapsulation: ViewEncapsulation.None,
	// Range preview while choosing the check-out in the always-open calendar
	providers: [{ provide: MAT_DATE_RANGE_SELECTION_STRATEGY, useClass: DefaultMatCalendarRangeStrategy }]
})
export class DisponibilidadComponent implements OnInit, AfterViewInit, OnDestroy {
	tokenCaptcha: string = '';
	siteKey = environment.recaptchaSiteKey;

	disponibilidad: { fecha: string; precio: number; estado: string; cancelable: number }[] = [];

	fechaInicio: Date | null = null;
	fechaFin: Date | null = null;
	precioMascota = 0;
	precioHabitacion = 0;
	precioBase = 0;
	precioTotal = 0;
	numeroNoches = 0;

	@ViewChild('calendario') calendario?: MatCalendar<Date>;
	rangoSeleccionado: DateRange<Date> | null = null;
	inicioCalendario: Date | null = null;
	readonly hoy = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); })();
	// Set on the first press of the pay button: from then on the list of what is missing is shown
	intentoPagar = false;
	// Fields turn red only after the first press of the pay button, not as soon as one is left empty
	readonly trasIntento: ErrorStateMatcher = { isErrorState: (control) => !!(control?.invalid && this.intentoPagar) };
	// The visitor chose a country code: changing the page language no longer changes it
	prefijoElegido = false;
	// Guests aged 3 and over; a baby under 3 in the cot is on top. The server checks the same limit.
	readonly maxHuespedes = MAX_HUESPEDES;
	verNoches = false;
	// On phones the bar with the total hides while the summary itself is on screen
	resumenVisible = false;
	private observador?: IntersectionObserver;
	private formatosFecha = new Map<string, Intl.DateTimeFormat>();

	tipoTarifa: 'cancelable' | 'no_cancelable' = 'no_cancelable';
	descuentoNoCancelable = 10;
	descuentoEuros = 0;
	diasCancelacion = 30;
	precioMascotaNoche = 10;
	minNoches = 1;
	// Longest stay that can be booked here; longer ones are arranged by email (the server checks it too)
	maxNoches = 60;
	maxNochesCancelable = 30;
	// VAT included in the price of stays of up to 30 nights; longer ones are exempt
	ivaPorcentaje = 10;
	readonly nochesMaxIva = 30;
	comisionPct = 0;
	// Acceptance of the booking terms: payment is not possible without it
	aceptaCondiciones = false;
	// Discount code: what the visitor typed, the code once the server accepted it, and why not
	codigoTexto = '';
	codigoAplicado: CodigoValido | null = null;
	codigoError: { clave: string; n?: number } | null = null;
	comprobandoCodigo = false;
	descuentoCodigoEuros = 0;
	horaCheckin = '16:00';
	horaCheckout = '11:00';

	get ivaPct(): number {
		return this.numeroNoches > 0 && this.numeroNoches <= this.nochesMaxIva ? this.ivaPorcentaje : 0;
	}

	// VAT contained in the total (prices are final, VAT included)
	get ivaImporte(): number {
		if (!this.ivaPct || this.precioTotal <= 0) return 0;
		return Math.round((this.precioTotal - this.precioTotal / (1 + this.ivaPct / 100)) * 100) / 100;
	}

	get precioConDescuento(): number {
		const habitacionDescontada = Math.round((this.precioHabitacion * (1 - this.descuentoNoCancelable / 100)) * 100) / 100;
		return Math.round((habitacionDescontada + this.precioMascota) * 100) / 100;
	}

	// True when the nights in the range have different prices: the price per night shown is an average (~)
	get preciosVariables(): boolean {
		if (!this.dias || this.dias.length < 2) return false;
		return this.dias.some((d: any) => d.precio !== this.dias[0].precio);
	}

	get todosLosDiasCancelables(): boolean {
		if (!this.fechaInicio || !this.fechaFin) return true;
		const inicio = this.formatearFechaLocal(this.fechaInicio);
		const fin = this.formatearFechaLocal(this.fechaFin);
		const diasRango = this.disponibilidad.filter(d => d.fecha >= inicio && d.fecha < fin);
		return diasRango.every(d => d.cancelable !== 0);
	}

	// Booking with less notice than the cancellation window leaves that window closed from the
	// start. In that case the flexible rate is not offered: it would be charging extra for a right
	// that never exists. The server applies this same rule when creating the booking.
	get ventanaCancelacionAbierta(): boolean {
		const limite = this.fechaLimiteCancelacionDe(this.fechaInicio);
		if (!limite) return true;
		const ahora = new Date();
		return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()) <= limite;
	}

	// Long stays are only offered with the non-refundable rate (the server checks it too)
	get estanciaLarga(): boolean {
		return this.numeroNoches > this.maxNochesCancelable;
	}

	get ofreceTarifaCancelable(): boolean {
		return this.todosLosDiasCancelables && this.ventanaCancelacionAbierta && !this.estanciaLarga;
	}

	// The non-refundable discount only makes sense if the range could have been
	// booked as refundable: if some day does not allow it, nothing is given up and nothing is
	// discounted. Both the price calculation and the cards use it, so that the
	// card can never show a price different from the one charged.
	get hayDescuentoNoCancelable(): boolean {
		return this.tipoTarifa === 'no_cancelable' && this.todosLosDiasCancelables && this.precioHabitacion > 0;
	}

	reserva: any = {
		nombre: '',
		apellidos: '',
		email: '',
		prefijo: '+34',
		telefono: '',
		huespedes: 4,
		conBebe: false,
		conMascota: false,
		nota: ''
	};

	dias: any = [];
	precioPorNoche = 0;

	pluralMap = {
		'=1': 'BOOKING.GUEST',
		'other': 'BOOKING.GUESTS'
	};

	nochesPluralMap = {
		'=1': 'BOOKING.NIGHT',
		'other': 'BOOKING.NIGHTS-LC'
	};

	constructor(
		private disponibilidadService: DisponibilidadService,
		private reservasService: ReservasService,
		private configuracionService: ConfiguracionService,
		private dialog: MatDialog,
		private loader: LoaderService,
		public layout: LayoutComponent,
		private route: ActivatedRoute,
		private router: Router,
		private snackBar: MatSnackBar,
		private translate: TranslateService,
		public idioma: IdiomaService,
		private dateAdapter: DateAdapter<Date>,
		private zona: NgZone,
		private elemento: ElementRef<HTMLElement>,
		private analitica: AnaliticaService,
		@Inject(PLATFORM_ID) private platformId: Object
	) { }

	ngOnInit(): void {
		this.disponibilidadService.getDisponibilidad().subscribe(data => {
			this.disponibilidad = data.map(d => ({
				...d,
				fecha: d.fecha.trim(),
				precio: Number(d.precio),
				cancelable: d.cancelable ?? 1
			}));
			// The calendar is already on screen: open it on the first month with a free day (a fully
			// booked month looked like there was nothing to book) and redraw it with the free and taken days
			const hoy = this.formatearFechaLocal(this.hoy);
			const primerLibre = this.disponibilidad.find(d => d.estado === 'disponible' && d.fecha >= hoy);
			if (primerLibre && !this.fechaInicio) {
				const [y, m] = primerLibre.fecha.split('-').map(Number);
				// startAt covers data that arrives before the calendar exists; activeDate, after
				this.inicioCalendario = new Date(y, m - 1, 1);
				if (this.calendario) this.calendario.activeDate = this.inicioCalendario;
			}
			this.calendario?.updateTodaysDate();
		});

		// Month and day names of the calendar in the language of the page
		this.ponerIdiomaCalendario();
		this.reserva.prefijo = prefijoPorIdioma(this.translate.currentLang());
		this.translate.onLangChange.subscribe(() => {
			this.ponerIdiomaCalendario();
			if (!this.prefijoElegido && !this.reserva.telefono) this.reserva.prefijo = prefijoPorIdioma(this.translate.currentLang());
		});

		this.configuracionService.getValor('descuento_no_cancelable').subscribe({
			next: (cfg) => { this.descuentoNoCancelable = parseFloat(cfg.valor) || 10; },
			error: () => { this.descuentoNoCancelable = 10; }
		});

		this.configuracionService.getValor('dias_cancelacion').subscribe({
			next: (cfg) => { this.diasCancelacion = parseInt(cfg.valor) || 30; },
			error: () => { this.diasCancelacion = 30; }
		});
		this.configuracionService.getValor('precio_mascota').subscribe({
			next: (cfg) => { this.precioMascotaNoche = parseFloat(cfg.valor) || 10; },
			error: () => { this.precioMascotaNoche = 10; }
		});
		this.configuracionService.getValor('min_noches').subscribe({
			next: (cfg) => { this.minNoches = parseInt(cfg.valor) || 1; },
			error: () => { this.minNoches = 1; }
		});
		this.configuracionService.getValor('max_noches').subscribe({
			next: (cfg) => { this.maxNoches = parseInt(cfg.valor) || 60; },
			error: () => { this.maxNoches = 60; }
		});
		this.configuracionService.getValor('max_noches_cancelable').subscribe({
			next: (cfg) => { this.maxNochesCancelable = parseInt(cfg.valor) || 30; this.onRangoChange(); },
			error: () => { this.maxNochesCancelable = 30; }
		});
		this.configuracionService.getValor('iva_porcentaje').subscribe({
			next: (cfg) => { const v = parseFloat(cfg.valor); this.ivaPorcentaje = Number.isFinite(v) ? v : 10; },
			error: () => { this.ivaPorcentaje = 10; }
		});
		this.configuracionService.getValor('comision_cancelacion').subscribe({
			next: (cfg) => { this.comisionPct = parseFloat(cfg.valor) || 0; },
			error: () => { this.comisionPct = 0; }
		});
		this.configuracionService.getValor('hora_checkin').subscribe({
			next: (cfg) => { this.horaCheckin = cfg.valor || '16:00'; },
			error: () => { this.horaCheckin = '16:00'; }
		});
		this.configuracionService.getValor('hora_checkout').subscribe({
			next: (cfg) => { this.horaCheckout = cfg.valor || '11:00'; },
			error: () => { this.horaCheckout = '11:00'; }
		});

		this.layout.captchaResuelto$.subscribe(token => {
			this.tokenCaptcha = token;
			this.enviarReserva();
		});

		// Return from Stripe Checkout (?pago=ok | ?pago=cancelado)
		this.route.queryParams.subscribe(params => {
			const pago = params['pago'];
			if (!pago || !isPlatformBrowser(this.platformId)) return;

			if (pago === 'ok') {
				const token = sessionStorage.getItem('reservaToken');
				sessionStorage.removeItem('reservaToken');
				this.analitica.pagoCompletado();
				this.dialog.open(PagoCompletadoComponent, { data: { token }, width: '400px' });
			} else if (pago === 'cancelado') {
				this.analitica.olvidarPago();
				this.snackBar.open(
					this.translate.instant('BOOKING.PAYMENT-CANCELLED'),
					undefined,
					{ duration: 5000, panelClass: ['snackbar-error'] }
				);
			}
			// Remove the parameter from the URL
			this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
		});
	}

	ngAfterViewInit(): void {
		if (!isPlatformBrowser(this.platformId) || typeof IntersectionObserver === 'undefined') return;
		const resumen = this.elemento.nativeElement.querySelector('#resumen');
		if (!resumen) return;
		this.observador = new IntersectionObserver(([entrada]) => {
			this.zona.run(() => this.resumenVisible = entrada.isIntersecting);
		});
		this.observador.observe(resumen);
	}

	ngOnDestroy(): void {
		this.observador?.disconnect();
	}

	cambiarHuespedes(delta: number): void {
		this.reserva.huespedes = Math.min(this.maxHuespedes, Math.max(1, this.reserva.huespedes + delta));
	}

	cambiarMascota(conMascota: boolean): void {
		this.reserva.conMascota = conMascota;
		this.onRangoModelChanged();
	}

	/** A number typed or pasted with its country code ("+47 912 34 567") moves the code to its field. */
	alCambiarTelefono(texto: string): void {
		const separado = separarPrefijo(texto ?? '');
		if (separado) {
			this.reserva.prefijo = separado.prefijo;
			this.reserva.telefono = separado.resto;
			this.prefijoElegido = true;
		} else {
			this.reserva.telefono = texto;
		}
	}

	private idiomaIntl(): string {
		const idioma = this.translate.currentLang() || 'es';
		return idioma === 'no' ? 'nb' : idioma; // Intl knows Norwegian as 'nb'
	}

	private ponerIdiomaCalendario(): void {
		this.dateAdapter.setLocale(this.idiomaIntl());
		this.calendario?.updateTodaysDate();
	}

	/** Dates in the visitor's language; the date pipe only has the Spanish locale data. */
	fechaTexto(fecha: Date | string | null, opciones: Intl.DateTimeFormatOptions): string {
		if (!fecha) return '';
		const valor = typeof fecha === 'string' ? new Date(fecha + 'T00:00:00') : fecha;
		const clave = this.idiomaIntl() + JSON.stringify(opciones);
		let formato = this.formatosFecha.get(clave);
		if (!formato) {
			formato = new Intl.DateTimeFormat(this.idiomaIntl(), opciones);
			this.formatosFecha.set(clave, formato);
		}
		return formato.format(valor);
	}

	/* Calendar always open. First click: check-in. Second click after it: check-out. A click on
	   an earlier day, or once both are set, starts a new range. */
	alElegirDia(dia: Date | null): void {
		if (!dia) return;
		if (!this.fechaInicio || this.fechaFin || dia <= this.fechaInicio) {
			this.fechaInicio = dia;
			this.fechaFin = null;
		} else {
			this.fechaFin = dia;
		}
		this.rangoSeleccionado = new DateRange(this.fechaInicio, this.fechaFin);
		this.onRangoChange();
		// The days that can be chosen depend on the check-in just picked
		this.calendario?.updateTodaysDate();
	}

	borrarFechas(): void {
		this.fechaInicio = null;
		this.fechaFin = null;
		this.rangoSeleccionado = null;
		this.onRangoChange();
		this.calendario?.updateTodaysDate();
	}

	/** What is still missing before paying, with the element to take the visitor to. */
	pendientes(formulario: NgForm): { clave: string; campo: string }[] {
		const lista: { clave: string; campo: string }[] = [];
		const invalido = (nombre: string) => !!formulario.controls[nombre]?.invalid;
		if (!this.fechaInicio || !this.fechaFin || this.precioTotal <= 0) lista.push({ clave: 'BOOKING.MISSING-DATES', campo: 'booking-fechas' });
		if (invalido('nombre')) lista.push({ clave: 'BOOKING.NAME', campo: 'booking-nombre' });
		if (invalido('apellidos')) lista.push({ clave: 'BOOKING.LAST-NAME', campo: 'booking-apellidos' });
		if (invalido('email')) lista.push({ clave: 'BOOKING.MISSING-EMAIL', campo: 'booking-email' });
		if (invalido('telefono') || invalido('prefijo')) lista.push({ clave: 'BOOKING.PHONE', campo: 'booking-telefono' });
		if (!this.aceptaCondiciones) lista.push({ clave: 'BOOKING.MISSING-TERMS', campo: 'booking-condiciones' });
		return lista;
	}

	/** Pay button: with everything filled in, the (invisible) reCAPTCHA and then Stripe. */
	pagar(formulario: NgForm): void {
		this.intentoPagar = true;
		formulario.form.markAllAsTouched();
		const faltan = this.pendientes(formulario);
		if (faltan.length === 0) {
			this.verificarCaptcha();
		} else if (faltan.length === 1) {
			this.irA(faltan[0].campo);
		}
	}

	irA(id: string): void {
		if (!isPlatformBrowser(this.platformId)) return;
		const elemento = document.getElementById(id);
		if (!elemento) return;
		elemento.scrollIntoView({ behavior: 'smooth', block: 'center' });
		const enfocable = elemento.matches('input, textarea, button') ? elemento : elemento.querySelector<HTMLElement>('input, textarea, button');
		enfocable?.focus({ preventScroll: true });
	}

	verificarCaptcha(): void {
		this.layout.captchaRef?.execute();
	}

	resetCaptcha(): void {
		try {
			this.layout.captchaRef?.reset();
		} catch (e) {
			console.warn('Could not reset reCAPTCHA:', e);
		}
	}

	onRangoModelChanged(): void {
		if (this.fechaInicio && this.fechaFin) this.onRangoChange();
	}

	onRangoChange(): void {
		if (!this.fechaInicio || !this.fechaFin) {
			this.precioHabitacion = 0;
			this.precioBase = 0;
			this.precioTotal = 0;
			this.descuentoEuros = 0;
			this.descuentoCodigoEuros = 0;
			return;
		}

		const inicio = this.formatearFechaLocal(this.fechaInicio);
		const fin = this.formatearFechaLocal(this.fechaFin);
		const diasEsperados = Math.ceil((new Date(fin).getTime() - new Date(inicio).getTime()) / (1000 * 60 * 60 * 24));
		const fechas = this.disponibilidad.filter(d => d.estado === 'disponible' && d.fecha >= inicio && d.fecha < fin);

		this.numeroNoches = diasEsperados;
		this.dias = fechas;

		this.precioHabitacion = (fechas.length === diasEsperados && diasEsperados >= this.minNoches && diasEsperados <= this.maxNoches)
			? fechas.reduce((total, d) => total + d.precio, 0)
			: 0;

		this.calcPrecioMascotas();
		this.precioBase = this.precioHabitacion + this.precioMascota;

		if (!this.ofreceTarifaCancelable) {
			this.tipoTarifa = 'no_cancelable';
		}

		this.aplicarDescuento();
		this.precioPorNoche = this.numeroNoches > 0 ? this.precioHabitacion / this.numeroNoches : 0;
		this.revalidarCodigo();
	}

	onTarifaChange(): void {
		// Whether the code covers the rate is already known, so it is not checked again
		this.aplicarDescuento();
	}

	aplicarDescuento(): void {
		const round2 = (n: number) => Math.round(n * 100) / 100;
		this.descuentoEuros = this.hayDescuentoNoCancelable
			? round2(this.precioHabitacion * (this.descuentoNoCancelable / 100))
			: 0;
		// The code comes off the accommodation after the non-refundable discount, never off the
		// pet supplement: the same calculation the server makes when the booking is created
		const base = round2(this.precioHabitacion - this.descuentoEuros);
		const c = this.codigoAplicado;
		const vale = !!c && this.precioHabitacion > 0 && this.codigoValeConTarifa;
		this.descuentoCodigoEuros = !vale || !c ? 0
			: c.tipo === 'fijo' ? round2(Math.min(c.valor, base)) : round2(base * Math.min(c.valor, 100) / 100);
		this.precioTotal = round2(base - this.descuentoCodigoEuros + this.precioMascota);
	}

	/** Whether the summary has prices to show: a stay is chosen and it can be booked. */
	get hayDesglose(): boolean {
		return !!this.fechaInicio && !!this.fechaFin && this.precioBase > 0;
	}

	/** Every code works with the non-refundable rate; the flexible one only takes some. */
	get codigoValeConTarifa(): boolean {
		return this.tipoTarifa === 'no_cancelable' || !!this.codigoAplicado?.valido_cancelable;
	}

	aplicarCodigo(): void {
		const codigo = this.codigoTexto.trim().toUpperCase();
		if (!codigo) return;
		this.comprobarCodigo(codigo, true);
	}

	quitarCodigo(): void {
		this.codigoAplicado = null;
		this.codigoError = null;
		this.codigoTexto = '';
		this.aplicarDescuento();
	}

	/**
	 * The dates changed: the code is checked again for the new stay. One that was entered before
	 * choosing the dates is applied now.
	 */
	private revalidarCodigo(): void {
		if (this.codigoAplicado) this.comprobarCodigo(this.codigoAplicado.codigo, false);
		else if (this.codigoError?.clave === 'BOOKING.CODE-NEED-DATES') this.aplicarCodigo();
	}

	private comprobarCodigo(codigo: string, porUsuario: boolean): void {
		if (!this.fechaInicio || !this.fechaFin || this.precioHabitacion <= 0) {
			if (porUsuario) this.codigoError = { clave: 'BOOKING.CODE-NEED-DATES' };
			return;
		}
		this.comprobandoCodigo = true;
		this.reservasService.validarCodigo({
			codigo,
			fechaInicio: this.formatearFechaLocal(this.fechaInicio),
			fechaFin: this.formatearFechaLocal(this.fechaFin),
		}).subscribe({
			next: (valido) => {
				this.comprobandoCodigo = false;
				this.codigoAplicado = valido;
				this.codigoError = null;
				this.codigoTexto = valido.codigo;
				this.aplicarDescuento();
			},
			error: (err) => {
				this.comprobandoCodigo = false;
				const motivo = err?.error?.motivo;
				const conocidos = ['NO_EXISTE', 'CADUCADO', 'FECHAS', 'MIN_NOCHES', 'AGOTADO', 'LIMITE'];
				this.codigoError = { clave: 'BOOKING.CODE-' + (conocidos.includes(motivo) ? motivo : 'ERROR'), n: err?.error?.minNoches };
				this.codigoAplicado = null;
				this.aplicarDescuento();
			}
		});
	}

	formatearFechaLocal(fecha: Date): string {
		const y = fecha.getFullYear();
		const m = (fecha.getMonth() + 1).toString().padStart(2, '0');
		const d = fecha.getDate().toString().padStart(2, '0');
		return `${y}-${m}-${d}`;
	}

	calcPrecioMascotas(): void {
		this.precioMascota = this.reserva.conMascota ? this.numeroNoches * this.precioMascotaNoche : 0;
	}

	enviarReserva(): void {
		if (!this.fechaInicio || !this.fechaFin || !this.layout.tokenCaptcha) return;

		const payload = {
			...this.reserva,
			idioma: this.translate.currentLang() || 'en',
			fechaInicio: this.formatearFechaLocal(this.fechaInicio),
			fechaFin: this.formatearFechaLocal(this.fechaFin),
			numeroNoches: this.numeroNoches,
			precio_total: this.precioTotal,
			tipo_tarifa: this.tipoTarifa,
			descuento_aplicado: (this.tipoTarifa === 'no_cancelable' && this.todosLosDiasCancelables) ? this.descuentoNoCancelable : 0,
			codigoDescuento: this.descuentoCodigoEuros > 0 ? this.codigoAplicado?.codigo : undefined,
			recaptcha: this.layout.tokenCaptcha,
			aceptaCondiciones: this.aceptaCondiciones
		};

		this.loader.mostrar();

		this.reservasService.enviarReserva(payload).subscribe({
			next: (res) => {
				// The backend returns the Stripe Checkout URL: redirect to the payment
				if (res?.url && isPlatformBrowser(this.platformId)) {
					// sessionStorage survives the trip to Stripe and comes back with the same tab,
					// so the link to the booking does not need to go through the URL
					if (res.token) sessionStorage.setItem('reservaToken', res.token);
					this.analitica.anotarPago(payload.precio_total);
					window.location.href = res.url;
					return;
				}
				this.loader.ocultar();
				alert('No se pudo iniciar el pago. Inténtalo de nuevo.');
			},
			error: err => {
				this.loader.ocultar();
				this.layout.resetCaptcha();

				alert(err?.error?.error || 'Error al enviar la reserva');
			}
		});
	}

	dateClass: MatCalendarCellClassFunction<Date> = (date: Date) => {
		const fechaStr = this.formatearFechaLocal(date);
		const dia = this.disponibilidad.find(d => d.fecha === fechaStr);
		const clases = dia?.estado ? [`dia-${dia.estado}`] : [];
		// Choosing the check-out: free days too close to the check-in for the minimum stay are
		// only dimmed, not struck through like taken days, which made them look booked
		if (this.fechaInicio && !this.fechaFin && date > this.fechaInicio) {
			const noches = Math.round((date.getTime() - this.fechaInicio.getTime()) / 86400000);
			if ((noches < this.minNoches || noches > this.maxNoches) && this.nochesLibres(this.fechaInicio, date)) clases.push('dia-corta');
		}
		return clases.join(' ');
	};

	/** Every night from the check-in up to the day before the given one is free. */
	private nochesLibres(desde: Date, hasta: Date): boolean {
		const cursor = new Date(desde);
		while (cursor < hasta) {
			if (!this.esDisponible(cursor)) return false;
			cursor.setDate(cursor.getDate() + 1);
		}
		return true;
	}

	private esDisponible(fecha: Date): boolean {
		const fechaStr = this.formatearFechaLocal(fecha);
		const dia = this.disponibilidad.find(d => d.fecha === fechaStr);
		return dia?.estado === 'disponible';
	}

	// Last day (inclusive) on which cancellation would be accepted. Same calculation the
	// server applies in fechaLimiteCancelacion(): check-in minus the notice days.
	get fechaLimiteCancelacion(): Date | null {
		if (this.tipoTarifa !== 'cancelable') return null;
		return this.fechaLimiteCancelacionDe(this.fechaInicio);
	}

	private fechaLimiteCancelacionDe(fechaInicio: Date | null): Date | null {
		if (!fechaInicio) return null;
		const limite = new Date(fechaInicio.getFullYear(), fechaInicio.getMonth(), fechaInicio.getDate());
		limite.setDate(limite.getDate() - (Number(this.diasCancelacion) || 0));
		return limite;
	}

	// What would be withheld if the guest cancelled this booking
	get comisionCancelacion(): number {
		if (this.tipoTarifa !== 'cancelable' || !this.comisionPct) return 0;
		return Math.round(this.precioTotal * this.comisionPct) / 100;
	}

	get nochesSeleccionadas(): number {
		if (!this.fechaInicio || !this.fechaFin) return 0;
		return Math.round((this.fechaFin.getTime() - this.fechaInicio.getTime()) / 86400000);
	}

	// A day is a valid check-in if the following min_noches nights are available
	private esCheckInValido(date: Date): boolean {
		const cursor = new Date(date);
		for (let i = 0; i < this.minNoches; i++) {
			if (!this.esDisponible(cursor)) return false;
			cursor.setDate(cursor.getDate() + 1);
		}
		return true;
	}

	// A day is a valid check-out if the night before is free: nobody sleeps on the
	// check-out day, so it does not need to be available itself.
	private esCheckOutPosible(date: Date): boolean {
		const anterior = new Date(date);
		anterior.setDate(anterior.getDate() - 1);
		return this.esDisponible(anterior);
	}

	dateFilter = (date: Date | null): boolean => {
		if (!date) return false;

		// Selecting check-out: require the minimum stay and every night in between to be available.
		// Dates before the start reset the range, so they are validated as check-in.
		if (this.fechaInicio && !this.fechaFin) {
			if (date <= this.fechaInicio) return this.esCheckInValido(date);

			const noches = Math.round((date.getTime() - this.fechaInicio.getTime()) / 86400000);
			if (noches < this.minNoches || noches > this.maxNoches) return false;

			const cursor = new Date(this.fechaInicio);
			while (cursor < date) {
				if (!this.esDisponible(cursor)) return false;
				cursor.setDate(cursor.getDate() + 1);
			}
			return true;
		}

		// No dates yet: the calendar uses this same filter for every cell, so
		// a day must stay active if it can be a check-in OR a check-out. If only
		// check-in were checked, the last days of a gap were greyed out and could not be used for check-out.
		return this.esCheckInValido(date) || this.esCheckOutPosible(date);
	};
}
