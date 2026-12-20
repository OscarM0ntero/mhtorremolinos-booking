import { Component, OnInit, ChangeDetectionStrategy, ViewChild } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DateRange, MatCalendar, MatCalendarCellClassFunction } from '@angular/material/datepicker';
import { DisponibilidadService } from '../../../../../services/disponibilidad.service';
import { ConfiguracionService } from '../../../../../services/configuracion.service';
import { NuevaOferta, Oferta, OfertasService } from '../../../../../services/ofertas.service';
import { copiarAlPortapapeles } from '../../../../../shared/portapapeles';

/**
 * Custom offers of the admin panel: a closed price for some dates, for one guest. Creating one
 * holds its days; the guest gets a private link (by email from here, or copied by hand), fills in
 * their details and pays by card. Expired or withdrawn offers give their days back.
 */
@Component({
	selector: 'app-admin-ofertas-manager',
	standalone: false,
	templateUrl: './admin-ofertas-manager.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './admin-ofertas-manager.component.scss'
})
export class AdminOfertasManagerComponent implements OnInit {
	ofertas: Oferta[] = [];
	creando = false;
	guardando = false;
	enviando: number | null = null;
	form: NuevaOferta = this.formVacio();

	// Calendar of the new offer
	@ViewChild('calendario') calendario?: MatCalendar<Date>;
	dias = new Map<string, { estado: string; precio: number; cancelable: boolean }>();
	/** Non-refundable discount of the website (%), to show what each rate would cost there */
	descuentoNoCancelable = 0;
	cargandoDias = false;
	fechaInicio: Date | null = null;
	fechaFin: Date | null = null;
	rango: DateRange<Date> | null = null;
	inicioCalendario = new Date();
	readonly manana = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1); return d; })();

	readonly idiomas = [
		{ valor: 'es', texto: 'Español' },
		{ valor: 'en', texto: 'Inglés' },
		{ valor: 'de', texto: 'Alemán' },
		{ valor: 'no', texto: 'Noruego' }
	];

	readonly estados: Record<Oferta['estado'], string> = {
		pendiente: 'Pendiente',
		pagada: 'Pagada',
		caducada: 'Caducada',
		anulada: 'Anulada'
	};

	constructor(
		private ofertasService: OfertasService,
		private disponibilidadService: DisponibilidadService,
		private configuracionService: ConfiguracionService,
		private snackBar: MatSnackBar
	) { }

	ngOnInit(): void {
		this.cargar();
	}

	cargar(): void {
		this.ofertasService.listar().subscribe({
			next: (data) => { this.ofertas = data; },
			error: () => this.aviso('Error al cargar las ofertas', true)
		});
	}

	nueva(): void {
		this.creando = true;
		this.form = this.formVacio();
		this.fechaInicio = this.fechaFin = null;
		this.rango = null;
		this.cargarDias();
		this.configuracionService.getValor('descuento_no_cancelable').subscribe({
			next: (c) => { this.descuentoNoCancelable = parseFloat(c.valor) || 0; },
			error: () => { this.descuentoNoCancelable = 0; }
		});
	}

	/** Every day with its state, so the calendar shows what is free right now */
	private cargarDias(): void {
		this.cargandoDias = true;
		this.disponibilidadService.getDisponibilidad().subscribe({
			next: (data) => {
				this.dias = new Map(data.map(d => [String(d.fecha).slice(0, 10), { estado: d.estado, precio: Number(d.precio) || 0, cancelable: d.cancelable !== 0 }]));
				const primero = data.find(d => d.estado === 'disponible' && String(d.fecha).slice(0, 10) >= this.texto(this.manana));
				this.inicioCalendario = primero ? new Date(`${String(primero.fecha).slice(0, 10)}T00:00:00`) : this.manana;
				this.cargandoDias = false;
			},
			error: () => { this.cargandoDias = false; this.aviso('Error al cargar la disponibilidad', true); }
		});
	}

	private libre(d: Date): boolean {
		return this.dias.get(this.texto(d))?.estado === 'disponible';
	}

	/** Every night from the check-in to the day before the given one is free */
	private nochesLibres(desde: Date, hasta: Date): boolean {
		const c = new Date(desde);
		while (c < hasta) {
			if (!this.libre(c)) return false;
			c.setDate(c.getDate() + 1);
		}
		return true;
	}

	filtroDias = (d: Date | null): boolean => {
		if (!d) return false;
		// Choosing the check-out: every night in between must be free (the check-out day itself
		// can be taken, nobody sleeps there). Earlier days start a new range.
		if (this.fechaInicio && !this.fechaFin && d > this.fechaInicio) return this.nochesLibres(this.fechaInicio, d);
		return this.libre(d);
	};

	claseDia: MatCalendarCellClassFunction<Date> = (d: Date) => {
		const estado = this.dias.get(this.texto(d))?.estado;
		return estado ? `dia-${estado}` : '';
	};

	/* First click: check-in. Second click after it: check-out. A click on an earlier day, or once
	   both are set, starts again. */
	alElegirDia(d: Date | null): void {
		if (!d) return;
		if (!this.fechaInicio || this.fechaFin || d <= this.fechaInicio) {
			this.fechaInicio = d;
			this.fechaFin = null;
		} else {
			this.fechaFin = d;
		}
		this.rango = new DateRange(this.fechaInicio, this.fechaFin);
		this.form.fecha_inicio = this.fechaInicio ? this.texto(this.fechaInicio) : '';
		this.form.fecha_fin = this.fechaFin ? this.texto(this.fechaFin) : '';
		this.calendario?.updateTodaysDate();
	}

	borrarFechas(): void {
		this.fechaInicio = this.fechaFin = null;
		this.rango = null;
		this.form.fecha_inicio = this.form.fecha_fin = '';
		this.calendario?.updateTodaysDate();
	}

	/**
	 * What the chosen nights would cost on the website, as a reference for the closed price: the
	 * calendar's prices with the flexible rate, and with the non-refundable discount. As on the
	 * booking page, nights marked non-cancellable in the calendar only have the non-refundable
	 * rate, without its discount.
	 */
	get preciosCalendario(): { cancelable: number | null; noCancelable: number } | null {
		if (!this.fechaInicio || !this.fechaFin) return null;
		let total = 0;
		let todasCancelables = true;
		const c = new Date(this.fechaInicio);
		while (c < this.fechaFin) {
			const dia = this.dias.get(this.texto(c));
			total += dia?.precio || 0;
			if (dia && !dia.cancelable) todasCancelables = false;
			c.setDate(c.getDate() + 1);
		}
		if (!total) return null;
		const round2 = (n: number) => Math.round(n * 100) / 100;
		return todasCancelables
			? { cancelable: total, noCancelable: round2(total * (1 - this.descuentoNoCancelable / 100)) }
			: { cancelable: null, noCancelable: total };
	}

	fechaLarga(d: Date): string {
		return d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
	}

	private texto(d: Date): string {
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	}

	cancelar(): void {
		this.creando = false;
	}

	guardar(enviar: boolean): void {
		this.guardando = true;
		this.ofertasService.crear({ ...this.form, cliente_email: this.form.cliente_email.trim() }).subscribe({
			next: ({ id_oferta, url }) => {
				this.guardando = false;
				this.creando = false;
				this.copiar(url, enviar ? undefined : 'Oferta creada. Enlace copiado al portapapeles');
				if (enviar) {
					this.enviar(id_oferta);
				} else {
					this.cargar();
				}
			},
			error: (err) => {
				this.guardando = false;
				this.aviso(err?.error?.error || 'Error al crear la oferta', true);
			}
		});
	}

	enviar(id: number): void {
		this.enviando = id;
		this.ofertasService.enviar(id).subscribe({
			next: () => { this.enviando = null; this.aviso('Oferta enviada por correo'); this.cargar(); },
			error: (err) => {
				this.enviando = null;
				this.aviso(err?.error?.error || 'Error al enviar la oferta', true);
				this.cargar();
			}
		});
	}

	anular(o: Oferta): void {
		if (!confirm(`¿Anular la oferta del ${this.fecha(o.fecha_inicio)} al ${this.fecha(o.fecha_fin)}? Sus fechas vuelven a quedar libres.`)) return;
		this.ofertasService.anular(o.id_oferta).subscribe({
			next: () => { this.aviso('Oferta anulada, fechas liberadas'); this.cargar(); },
			error: (err) => this.aviso(err?.error?.error || 'Error al anular la oferta', true)
		});
	}

	copiar(url: string, texto = 'Enlace copiado al portapapeles'): void {
		copiarAlPortapapeles(url).then(copiado => this.aviso(copiado ? texto : url));
	}

	fecha(d: string | null): string {
		if (!d) return '';
		const s = String(d);
		if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.split('-').reverse().join('/');
		return new Date(s).toLocaleString('es-ES', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
	}

	get noches(): number {
		const { fecha_inicio: a, fecha_fin: b } = this.form;
		if (!a || !b || b <= a) return 0;
		return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
	}

	/** Price per night, to compare the closed price with the calendar's */
	get porNoche(): number {
		return this.noches && this.form.precio_total ? Number(this.form.precio_total) / this.noches : 0;
	}

	get valido(): boolean {
		const f = this.form;
		const email = f.cliente_email.trim();
		return this.noches > 0 && Number(f.precio_total) >= 1
			&& (!f.mascota_permitida || Number(f.precio_mascota) >= 0)
			&& (!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
			&& f.dias_validez >= 1 && f.dias_validez <= 30;
	}

	get puedeEnviar(): boolean {
		return this.valido && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.form.cliente_email.trim());
	}

	private aviso(texto: string, error = false): void {
		this.snackBar.open(texto, undefined, { duration: 4000, panelClass: [error ? 'snackbar-error' : 'snackbar-success'] });
	}

	private formVacio(): NuevaOferta {
		return {
			fecha_inicio: '', fecha_fin: '', precio_total: null, mascota_permitida: false, precio_mascota: null,
			tipo_tarifa: 'no_cancelable', condiciones: '', cliente_nombre: '', cliente_email: '', idioma: 'es', dias_validez: 3
		};
	}
}
