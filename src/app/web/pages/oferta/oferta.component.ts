// Public page of a custom offer (/offer/:token). The token in the email is the credential, as for
// the booking page. The guest fills in their details here and pays by card through Stripe.
import { Component, OnInit, ChangeDetectionStrategy, Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser, Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { NgForm } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { OfertaPublica, OfertasService } from '../../../services/ofertas.service';
import { ConfiguracionService } from '../../../services/configuracion.service';
import { IdiomaService } from '../../../services/idioma.service';
import { MAX_HUESPEDES } from '../../../shared/capacidad';

const PREFIJOS: Record<string, string> = { es: '+34', en: '+44', de: '+49', no: '+47' };

@Component({
	selector: 'app-oferta',
	standalone: false,
	templateUrl: './oferta.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './oferta.component.scss'
})
export class OfertaComponent implements OnInit {
	token = '';
	oferta: OfertaPublica | null = null;
	cargando = true;
	noEncontrada = false;
	pagoRecibido = false;
	pagando = false;
	intento = false;
	faltan: string[] = [];
	horaCheckin = '16:00';
	horaCheckout = '11:00';
	readonly opcionesHuespedes = Array.from({ length: MAX_HUESPEDES }, (_, i) => i + 1);

	form = {
		nombre: '', apellidos: '', email: '', prefijo: '+34', telefono: '',
		huespedes: 2, conBebe: false, conMascota: false, nota: '', aceptaCondiciones: false
	};

	constructor(
		private route: ActivatedRoute,
		private location: Location,
		private ofertas: OfertasService,
		private configuracion: ConfiguracionService,
		private snackBar: MatSnackBar,
		private translate: TranslateService,
		public idioma: IdiomaService,
		@Inject(PLATFORM_ID) private platformId: object
	) { }

	ngOnInit(): void {
		this.token = this.route.snapshot.paramMap.get('token') || '';
		this.form.prefijo = PREFIJOS[this.idioma.actual()] || '+34';
		this.configuracion.getValor('hora_checkin').subscribe({ next: c => { this.horaCheckin = c.valor || '16:00'; }, error: () => { } });
		this.configuracion.getValor('hora_checkout').subscribe({ next: c => { this.horaCheckout = c.valor || '11:00'; }, error: () => { } });

		// Back from Stripe Checkout (?pago=ok | ?pago=cancelado)
		const pago = this.route.snapshot.queryParamMap.get('pago');
		if (pago && isPlatformBrowser(this.platformId)) {
			if (pago === 'ok') this.pagoRecibido = true;
			if (pago === 'cancelado') {
				this.snackBar.open(this.translate.instant('BOOKING.PAYMENT-CANCELLED'), undefined, { duration: 5000, panelClass: ['snackbar-error'] });
			}
			// Only the address bar: a router navigation here would build the page again without the parameter
			this.location.replaceState(this.location.path().split('?')[0]);
		}
		this.cargar();
	}

	private cargar(): void {
		this.ofertas.publica(this.token).subscribe({
			next: (o) => {
				this.oferta = o;
				this.cargando = false;
				if (!this.form.nombre && o.cliente_nombre) this.form.nombre = o.cliente_nombre;
				if (!this.form.email && o.cliente_email) this.form.email = o.cliente_email;
			},
			error: () => { this.noEncontrada = true; this.cargando = false; }
		});
	}

	get total(): number {
		if (!this.oferta) return 0;
		return this.oferta.precio_total + (this.form.conMascota ? this.oferta.precio_mascota : 0);
	}

	get ivaImporte(): number {
		const pct = this.oferta?.iva_pct || 0;
		return pct > 0 ? Math.round((this.total - this.total / (1 + pct / 100)) * 100) / 100 : 0;
	}

	get comision(): number {
		const pct = this.oferta?.comision_cancelacion_pct || 0;
		return Math.round(this.total * pct) / 100;
	}

	fecha(d: string | null | undefined, opciones: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
		if (!d) return '';
		const valor = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d);
		const locale = { es: 'es-ES', en: 'en-GB', de: 'de-DE', no: 'nb-NO' }[this.idioma.actual()] || 'es-ES';
		return valor.toLocaleDateString(locale, opciones);
	}

	pagar(formulario: NgForm): void {
		if (!this.oferta || this.pagando) return;
		this.intento = true;
		formulario.form.markAllAsTouched();
		const t = (clave: string) => this.translate.instant(clave);
		const f = this.form;
		this.faltan = [];
		if (!f.nombre.trim()) this.faltan.push(t('BOOKING.NAME'));
		if (!f.apellidos.trim()) this.faltan.push(t('BOOKING.LAST-NAME'));
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) this.faltan.push(t('BOOKING.MISSING-EMAIL'));
		if (!f.telefono.trim()) this.faltan.push(t('BOOKING.PHONE'));
		if (!f.aceptaCondiciones) this.faltan.push(t('BOOKING.MISSING-TERMS'));
		if (this.faltan.length) return;

		this.pagando = true;
		this.ofertas.reservar(this.token, { ...f, conMascota: f.conMascota && this.oferta.mascota_permitida }).subscribe({
			next: ({ url }) => { window.location.href = url; },
			error: (err) => {
				this.pagando = false;
				const clave = err?.status === 409 ? 'OFFER.UNAVAILABLE-TITLE' : 'OFFER.PAYMENT-ERROR';
				this.snackBar.open(t(clave), undefined, { duration: 6000, panelClass: ['snackbar-error'] });
				if (err?.status === 409) this.cargar();
			}
		});
	}
}
