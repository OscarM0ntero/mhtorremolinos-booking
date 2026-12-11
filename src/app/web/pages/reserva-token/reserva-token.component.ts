// Public page to manage a booking through a magic link (/booking/:token).
// No account needed: the token in the email is the credential.
import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { LoaderService } from '../../../services/loader.service';
import { IdiomaService } from '../../../services/idioma.service';
import { ConfirmarCancelacionComponent } from './confirmar-cancelacion.component';

@Component({
	selector: 'app-reserva-token',
	standalone: false,
	templateUrl: './reserva-token.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './reserva-token.component.scss'
})
export class ReservaTokenComponent implements OnInit {
	token = '';
	reserva: any = null;
	cargando = true;
	noEncontrada = false;
	cancelando = false;
	horaCheckin = '16:00';
	horaCheckout = '11:00';
	readonly direccion = 'Calle Loma de los Riscos 117, 29620 Torremolinos, Málaga';
	readonly urlMapa = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(this.direccion);

	constructor(
		private route: ActivatedRoute,
		private http: HttpClient,
		private dialog: MatDialog,
		private snackBar: MatSnackBar,
		private translate: TranslateService,
		private loader: LoaderService,
		public idioma: IdiomaService
	) { }

	ngOnInit(): void {
		this.token = this.route.snapshot.paramMap.get('token') || '';
		this.cargar();

		this.http.get<any>('/api/configuracion/hora_checkin').subscribe({
			next: (c) => { this.horaCheckin = c.valor || '16:00'; }, error: () => { }
		});
		this.http.get<any>('/api/configuracion/hora_checkout').subscribe({
			next: (c) => { this.horaCheckout = c.valor || '11:00'; }, error: () => { }
		});
	}

	private cargar(): void {
		this.cargando = true;
		this.http.get(`/api/reservas/token/${this.token}`).subscribe({
			next: (r) => { this.reserva = r; this.cargando = false; },
			error: () => { this.noEncontrada = true; this.cargando = false; }
		});
	}

	// Amount shown next to the payment status. If the booking was refunded, what
	// matters is what was refunded, not what was charged: showing the paid amount read
	// "Reembolsado · 940,00 €" when 921,20 € had actually been refunded.
	get importeDelPago(): number {
		if (!this.reserva) return 0;
		return this.reserva.estado_pago === 'reembolsado'
			? this.reserva.importe_reembolsable
			: this.reserva.importe_pagado;
	}

	get noches(): number {
		if (!this.reserva) return 0;
		const ini = new Date(this.reserva.fecha_inicio).getTime();
		const fin = new Date(this.reserva.fecha_fin).getTime();
		return Math.round((fin - ini) / 86400000);
	}

	get urlCalendario(): string {
		return `/api/reservas/token/${encodeURIComponent(this.token)}/calendario.ics`;
	}

	// Email to ask for a change, with the booking code and dates already written
	get mailtoCambio(): string {
		const r = this.reserva;
		if (!r) return 'mailto:info@mhtorremolinos.com';
		const asunto = this.translate.instant('MANAGE.CHANGE-SUBJECT', { code: r.codigo || '' }).trim();
		const fecha = (f: string) => {
			const d = new Date(f);
			return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
		};
		const cuerpo = `${r.codigo || ''}\n${fecha(r.fecha_inicio)} → ${fecha(r.fecha_fin)}\n\n`;
		return `mailto:info@mhtorremolinos.com?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
	}

	get claseEstado(): string {
		return 'estado-' + (this.reserva?.estado_reserva || '').toLowerCase();
	}

	confirmarCancelacion(): void {
		const ref = this.dialog.open(ConfirmarCancelacionComponent, {
			data: {
				importe: this.reserva.importe_reembolsable,
				pagado: this.reserva.importe_pagado ?? this.reserva.precio_total,
				comision: this.reserva.comision_cancelacion,
				pct: this.reserva.comision_cancelacion_pct
			}
		});

		ref.afterClosed().subscribe(confirmado => {
			if (confirmado) this.cancelar();
		});
	}

	private cancelar(): void {
		this.cancelando = true;
		this.loader.mostrar();
		this.http.post(`/api/reservas/token/${this.token}/cancelar`, {}).subscribe({
			next: () => {
				this.loader.ocultar();
				this.cancelando = false;
				this.snackBar.open(
					this.translate.instant('MANAGE.CANCEL-OK'),
					undefined,
					{ duration: 6000, panelClass: ['snackbar-success'] }
				);
				this.cargar();
			},
			error: (err) => {
				this.loader.ocultar();
				this.cancelando = false;
				this.snackBar.open(
					err?.error?.error || this.translate.instant('MANAGE.CANCEL-ERROR'),
					undefined,
					{ duration: 8000, panelClass: ['snackbar-error'] }
				);
			}
		});
	}
}
