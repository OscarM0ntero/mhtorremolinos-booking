import { Component, OnInit, ViewEncapsulation, ChangeDetectionStrategy } from '@angular/core';
import { Reserva, ReservasService } from '../../../../../services/reservas.service';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ConfirmStateDialogComponent } from './dialogs/confirm-state-dialog.component';
import { EditBookingDialogComponent } from './dialogs/edit-booking-dialog.component';
import { TranslateService } from '@ngx-translate/core';
import { copiarAlPortapapeles } from '../../../../../shared/portapapeles';

@Component({
	selector: 'app-admin-booking-manager',
	standalone: false,
	templateUrl: './admin-booking-manager.component.html',
	styleUrl: './admin-booking-manager.component.scss',
	changeDetection: ChangeDetectionStrategy.Eager,
	encapsulation: ViewEncapsulation.None
})
export class AdminBookingManagerComponent implements OnInit {
	reservas: Reserva[] = [];
	reservasFiltradas: Reserva[] = [];
	estadoFiltro: string = '';
	textoBusqueda: string = '';
	estados = ['Pendiente', 'Confirmada', 'Rechazada', 'Cancelada', 'Finalizada'];

	// Default view: what the administrator needs to see every day.
	// Hides cancelled, rejected and pending bookings (with Stripe, "Pendiente" no longer means
	// "awaiting approval" but a payment the guest never finished).
	soloRelevantes = true;

	// Opens the exact terms this booking accepted in a new tab (only on click, so never on the server)
	verCondiciones(reserva: any): void {
		const ventana = window.open('', '_blank');
		this.reservasService.getCondicionesAceptadas(reserva.id_reserva).subscribe({
			next: (c) => {
				if (!ventana) return;
				const fecha = new Date(c.condiciones_aceptadas).toLocaleString('es-ES');
				ventana.document.title = `Condiciones aceptadas · ${c.codigo || reserva.id_reserva}`;
				ventana.document.body.innerHTML = `<main style="max-width:760px;margin:32px auto;padding:0 20px;font-family:system-ui,sans-serif;line-height:1.55;color:#222">
					<p style="color:#555;font-size:14px">Reserva ${c.codigo || reserva.id_reserva} · aceptadas el ${fecha} · idioma ${c.idioma.toUpperCase()}</p>
					${c.texto}</main>`;
			},
			error: (err) => {
				ventana?.close();
				this.snackBar.open(err?.error?.error || 'No se pudo cargar el texto de las condiciones', undefined, { duration: 4000, panelClass: ['snackbar-error'] });
			}
		});
	}

	constructor(
		private reservasService: ReservasService,
		private dialog: MatDialog,
		private snackBar: MatSnackBar,
		private translate: TranslateService
	) { }

	ngOnInit(): void {
		this.cargarReservas();
	}

	cargarReservas(): void {
		const obs = this.estadoFiltro
			? this.reservasService.getReservasPorEstado(this.estadoFiltro)
			: this.reservasService.getTodasReservas();

		obs.subscribe(res => {
			this.reservas = this.ordenar(res);
			this.aplicarFiltroTexto();
		});
	}

	// Group used to sort the list: upcoming stays first.
	//   1 upcoming confirmed · 2 past stays · 3 unfinished payments · 4 cancelled/rejected
	private grupo(r: Reserva): number {
		const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
		const terminada = new Date(r.fecha_fin) < hoy;

		if (r.estado_reserva === 'Cancelada' || r.estado_reserva === 'Rechazada') return 4;
		if (r.estado_reserva === 'Pendiente') return 3;
		if (r.estado_reserva === 'Confirmada' && !terminada) return 1;
		return 2;
	}

	private ordenar(lista: Reserva[]): Reserva[] {
		return [...lista].sort((a, b) => {
			const ga = this.grupo(a), gb = this.grupo(b);
			if (ga !== gb) return ga - gb;

			const fa = new Date(a.fecha_inicio).getTime();
			const fb = new Date(b.fecha_inicio).getTime();
			// Upcoming ones from nearest to furthest; the rest, most recent first
			return ga === 1 ? fa - fb : fb - fa;
		});
	}

	aplicarFiltroTexto(): void {
		// When a specific state is selected that choice is respected; otherwise the default view applies
		const base = (this.soloRelevantes && !this.estadoFiltro)
			? this.reservas.filter(r => this.grupo(r) <= 2)
			: this.reservas;

		const q = this.textoBusqueda.trim().toLowerCase();
		if (!q) {
			this.reservasFiltradas = [...base];
			return;
		}
		this.reservasFiltradas = base.filter(r => {
			const nombre = this.getNombreCompleto(r).toLowerCase();
			const email = (r.email || r.cliente_email || '').toLowerCase();
			const id = r.id_reserva.toString();
			return nombre.includes(q) || email.includes(q) || id.includes(q);
		});
	}

	getNombreCompleto(r: Reserva): string {
		const nombre = r.nombre || r.cliente_nombre || '';
		const apellidos = r.apellidos || r.cliente_apellidos || '';
		return `${nombre} ${apellidos}`.trim() || 'Cliente eliminado';
	}

	getEmail(r: Reserva): string {
		return r.email || r.cliente_email || '—';
	}

	// Language the guest used on the website (to know how to write to them) and card country
	getIdiomaPais(r: Reserva): string {
		const idiomas: Record<string, string> = { es: 'Español', en: 'English', de: 'Deutsch', no: 'Norsk' };
		const partes = [];
		if (r.cliente_idioma) partes.push(idiomas[r.cliente_idioma] || r.cliente_idioma);
		if (r.cliente_pais) partes.push(r.cliente_pais);
		return partes.join(' · ');
	}

	getTelefono(r: Reserva): string {
		const prefijo = r.prefijo || r.cliente_prefijo || '';
		const tel = r.telefono || r.cliente_telefono || '';
		return tel ? `${prefijo} ${tel}`.trim() : '—';
	}

	calcularNoches(inicio: string, fin: string): number {
		const d1 = new Date(inicio);
		const d2 = new Date(fin);
		return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
	}

	// Fees withheld on cancellation. Same calculation as calcularComision() on the server:
	// the percentage is frozen in the booking, so it does not depend on the current configuration.
	gastosRetenidos(r: any): number {
		const pct = Number(r?.comision_cancelacion_pct) || 0;
		const base = Number(r?.importe_pagado ?? r?.precio_total) || 0;
		if (pct <= 0 || base <= 0) return 0;
		return Math.round(base * pct) / 100;
	}

	// For refunded bookings the refunded amount is shown next to the payment status, not the charged one:
	// otherwise it read "Reembolsado · 940,00 €" when 921,20 € had been refunded.
	importeDelPago(r: any): number {
		const pagado = Number(r?.importe_pagado) || 0;
		return r?.estado_pago === 'reembolsado'
			? Math.round((pagado - this.gastosRetenidos(r)) * 100) / 100
			: pagado;
	}

	// Last day (inclusive) on which the guest can cancel. Same calculation as the server
	// in fechaLimiteCancelacion(): check-in date minus the booking's notice days.
	fechaLimiteCancelacion(r: any): Date | null {
		if (!r?.fecha_inicio) return null;
		const d = new Date(r.fecha_inicio);
		const limite = new Date(d.getFullYear(), d.getMonth(), d.getDate());
		limite.setDate(limite.getDate() - (Number(r.dias_cancelacion) || 0));
		return limite;
	}

	plazoCancelacionPasado(r: any): boolean {
		const limite = this.fechaLimiteCancelacion(r);
		if (!limite) return false;
		const ahora = new Date();
		return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()) > limite;
	}

	getBadgeClass(estado: string): string {
		const map: Record<string, string> = {
			'Pendiente': 'badge-pendiente',
			'Confirmada': 'badge-confirmada',
			'Rechazada': 'badge-rechazada',
			'Cancelada': 'badge-cancelada',
			'Finalizada': 'badge-finalizada'
		};
		return map[estado] || '';
	}

	getCardClass(estado: string): string {
		const map: Record<string, string> = {
			'Pendiente': 'card-pendiente',
			'Confirmada': 'card-confirmada',
			'Rechazada': 'card-rechazada',
			'Cancelada': 'card-cancelada',
			'Finalizada': 'card-finalizada'
		};
		return map[estado] || '';
	}

	editarReserva(reserva: Reserva): void {
		const ref = this.dialog.open(EditBookingDialogComponent, { data: reserva, maxWidth: '95vw' });

		ref.afterClosed().subscribe(datos => {
			if (!datos) return;
			this.reservasService.actualizarReserva(reserva.id_reserva, datos).subscribe({
				next: () => {
					this.aviso('Reserva actualizada', true);
					this.cargarReservas();
				},
				error: (err) => this.aviso(err?.error?.error || 'No se pudo actualizar la reserva', false)
			});
		});
	}

	reenviarConfirmacion(reserva: Reserva): void {
		this.reservasService.reenviarConfirmacion(reserva.id_reserva).subscribe({
			next: () => this.aviso('Email reenviado al huésped', true),
			error: () => this.aviso('No se pudo reenviar el email', false)
		});
	}

	// Guest's private link, to paste into a WhatsApp message or a manual email
	copiarEnlace(reserva: Reserva): void {
		if (!reserva.token_acceso) {
			this.aviso('Esta reserva no tiene enlace de gestión', false);
			return;
		}
		const url = `${window.location.origin}/reserva/${reserva.token_acceso}`;
		copiarAlPortapapeles(url).then(copiado => {
			if (copiado) {
				this.aviso('Enlace copiado al portapapeles', true);
			} else {
				// Nothing worked: the link is shown so it can be copied by hand
				window.prompt('No se pudo copiar solo. Copia el enlace de aquí:', url);
			}
		});
	}

	private aviso(texto: string, ok: boolean): void {
		this.snackBar.open(texto, undefined, {
			duration: 4000,
			panelClass: [ok ? 'snackbar-success' : 'snackbar-error']
		});
	}

	// Only the state changes that make sense from the current state are offered.
	// It must match the backend's TRANSICIONES table, which is the source of truth.
	accionesEstado(r: Reserva): { estado: string; etiqueta: string; icono: string; peligro: boolean; motivo?: 'cliente' | 'titular' }[] {
		const estanciaTerminada = new Date(r.fecha_fin) < new Date();

		// Pendiente = unfinished payment. It is cleaned up automatically (expired Stripe session +
		// reconciliation job), so cancelling it by hand is not offered.
		if (r.estado_reserva === 'Pendiente') {
			return [{ estado: 'Confirmada', etiqueta: 'Confirmar', icono: 'check_circle', peligro: false }];
		}

		if (r.estado_reserva === 'Confirmada') {
			// Two ways to cancel: at the guest's request (the cancellation fees in the terms apply) or
			// by the owner (double booking, damage...: section 5 of the terms promises a full refund)
			const acciones: { estado: string; etiqueta: string; icono: string; peligro: boolean; motivo?: 'cliente' | 'titular' }[] = [
				{ estado: 'Cancelada', etiqueta: 'Cancelar (lo pide el huésped)', icono: 'cancel', peligro: true, motivo: 'cliente' },
				{ estado: 'Cancelada', etiqueta: 'Cancelar por nuestra parte', icono: 'event_busy', peligro: true, motivo: 'titular' }
			];
			if (estanciaTerminada) {
				acciones.unshift({ estado: 'Finalizada', etiqueta: 'Marcar finalizada', icono: 'task_alt', peligro: false });
			}
			return acciones;
		}

		// Cancelada, Rechazada and Finalizada are final states
		return [];
	}

	cambiarEstado(reserva: Reserva, destino: string, motivo?: 'cliente' | 'titular'): void {
		const pagado = Number(reserva.importe_pagado || reserva.precio_total) || 0;
		const hayQueReembolsar = reserva.estado_pago === 'pagado'
			&& ['Cancelada', 'Rechazada'].includes(destino);
		// What the server will refund: everything when we cancel, minus the booking's fee when the guest asks
		const gastos = motivo === 'titular' ? 0 : this.gastosRetenidos(reserva);
		const importe = (Math.round((pagado - gastos) * 100) / 100).toFixed(2);

		const textos: Record<string, { titulo: string; mensaje: string }> = {
			'Confirmada': {
				titulo: '¿Confirmar la reserva?',
				mensaje: 'Se bloquearán esos días en el calendario y se enviará al huésped un email de confirmación.'
			},
			'Finalizada': {
				titulo: '¿Marcar como finalizada?',
				mensaje: 'La estancia pasa al histórico. Los días siguen bloqueados y no se envía ningún email.'
			},
			'Cancelada': motivo === 'titular'
				? {
					titulo: '¿Cancelar la reserva por nuestra parte?',
					mensaje: 'Úsalo cuando la cancelación es cosa nuestra (doble reserva, avería…). Se devuelve el importe íntegro, los días vuelven a estar disponibles y el huésped recibe un correo de disculpa.'
				}
				: {
					titulo: '¿Cancelar la reserva a petición del huésped?',
					mensaje: `Los días volverán a estar disponibles y se avisará al huésped por email.${gastos > 0 ? ` Se retienen ${gastos.toFixed(2)} € de gastos de cancelación.` : ''}`
				},
			'Rechazada': {
				titulo: '¿Rechazar la reserva?',
				mensaje: 'Los días volverán a estar disponibles y se avisará al huésped por email.'
			}
		};

		const ref = this.dialog.open(ConfirmStateDialogComponent, {
			data: {
				titulo: textos[destino].titulo,
				mensaje: textos[destino].mensaje,
				aviso: hayQueReembolsar
					? `Se devolverán ${importe} € al huésped por Stripe. Esta acción no se puede deshacer.`
					: undefined,
				textoBoton: 'Sí, continuar',
				peligro: destino === 'Cancelada' || destino === 'Rechazada'
			}
		});

		ref.afterClosed().subscribe(confirmado => {
			if (!confirmado) return;
			this.reservasService.actualizarEstadoReserva(reserva.id_reserva, destino, motivo).subscribe({
				next: () => {
					this.aviso(hayQueReembolsar ? `Reserva cancelada y ${importe} € reembolsados` : 'Estado actualizado', true);
					this.cargarReservas();
				},
				error: (err) => {
					this.aviso(err?.error?.error || 'No se pudo cambiar el estado', false);
					this.cargarReservas();
				}
			});
		});
	}
}
