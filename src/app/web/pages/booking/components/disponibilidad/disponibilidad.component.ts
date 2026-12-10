import { Component, OnInit, ViewEncapsulation, ChangeDetectionStrategy } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Inject, PLATFORM_ID } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { DisponibilidadService } from '../../../../../services/disponibilidad.service';
import { MatCalendarCellClassFunction } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { LoaderService } from '../../../../../services/loader.service';
import { PagoCompletadoComponent } from './dialogs/pago-completado.component';
import { environment } from '../../../../../../environments/environment';
import { LayoutComponent } from '../../../layout/layout.component';
import { PREFIJOS_TELEFONO } from '../../../../../shared/prefijos';
import { ReservasService } from '../../../../../services/reservas.service';
import { ConfiguracionService } from '../../../../../services/configuracion.service';
import { IdiomaService } from '../../../../../services/idioma.service';

@Component({
	selector: 'app-disponibilidad',
	standalone: false,
	templateUrl: './disponibilidad.component.html',
	styleUrls: ['./disponibilidad.component.scss'],
	changeDetection: ChangeDetectionStrategy.Eager,
	encapsulation: ViewEncapsulation.None
})
export class DisponibilidadComponent implements OnInit {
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
	mostrarResumen = false;

	tipoTarifa: 'cancelable' | 'no_cancelable' = 'no_cancelable';
	descuentoNoCancelable = 10;
	descuentoEuros = 0;
	diasCancelacion = 30;
	precioMascotaNoche = 10;
	minNoches = 1;
	comisionPct = 0;
	// Acceptance of the booking terms: payment is not possible without it
	aceptaCondiciones = false;
	horaCheckin = '16:00';
	horaCheckout = '11:00';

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

	get ofreceTarifaCancelable(): boolean {
		return this.todosLosDiasCancelables && this.ventanaCancelacionAbierta;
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

	prefijos = PREFIJOS_TELEFONO;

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
				this.dialog.open(PagoCompletadoComponent, { data: { token }, width: '400px' });
			} else if (pago === 'cancelado') {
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
			return;
		}

		const inicio = this.formatearFechaLocal(this.fechaInicio);
		const fin = this.formatearFechaLocal(this.fechaFin);
		const diasEsperados = Math.ceil((new Date(fin).getTime() - new Date(inicio).getTime()) / (1000 * 60 * 60 * 24));
		const fechas = this.disponibilidad.filter(d => d.estado === 'disponible' && d.fecha >= inicio && d.fecha < fin);

		this.numeroNoches = diasEsperados;
		this.dias = fechas;

		this.precioHabitacion = (fechas.length === diasEsperados && diasEsperados >= this.minNoches)
			? fechas.reduce((total, d) => total + d.precio, 0)
			: 0;

		this.calcPrecioMascotas();
		this.precioBase = this.precioHabitacion + this.precioMascota;

		if (!this.ofreceTarifaCancelable) {
			this.tipoTarifa = 'no_cancelable';
		}

		this.aplicarDescuento();
		this.precioPorNoche = this.numeroNoches > 0 ? this.precioHabitacion / this.numeroNoches : 0;
	}

	onTarifaChange(): void {
		this.aplicarDescuento();
	}

	aplicarDescuento(): void {
		if (this.hayDescuentoNoCancelable) {
			this.descuentoEuros = Math.round(this.precioHabitacion * (this.descuentoNoCancelable / 100) * 100) / 100;
			this.precioTotal = Math.round((this.precioHabitacion - this.descuentoEuros + this.precioMascota) * 100) / 100;
		} else {
			this.descuentoEuros = 0;
			this.precioTotal = this.precioBase;
		}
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
		return dia?.estado ? `dia-${dia.estado}` : '';
	};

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
			if (noches < this.minNoches) return false;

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
