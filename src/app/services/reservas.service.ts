import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Reserva {
	id_reserva: number;
	codigo?: string | null;
	codigo_descuento?: string | null;
	descuento_codigo?: number | null;
	id_usuario: number;
	fecha_inicio: string;
	fecha_fin: string;
	n_personas: number;
	bebe: boolean;
	mascota: boolean;
	nota_adicional: string;
	precio_total: number;
	tipo_tarifa: 'cancelable' | 'no_cancelable';
	descuento_aplicado: number;
	// Configuration snapshot at booking time
	dias_cancelacion: number;
	precio_mascota_noche: number;
	fecha_creacion: string;
	estado_reserva: string;
	actualizado: string;
	// Stripe payment
	estado_pago?: 'pendiente' | 'pagado' | 'reembolsado';
	importe_pagado?: number;
	// Cancellation fees: the percentage is frozen when booking, and comision_stripe
	// stores what Stripe actually charged (informational only, not used in the calculation)
	comision_cancelacion_pct?: number;
	comision_stripe?: number;
	stripe_checkout_session_id?: string;
	stripe_payment_intent_id?: string;
	token_acceso?: string;
	// When the terms were accepted. NULL for bookings made before the checkbox existed.
	condiciones_aceptadas?: string;
	id_condiciones_version?: number | null;
	// Private administrator note (never shown to the guest)
	nota_admin?: string;
	// Data of the active user (via JOIN, if the account exists)
	nombre?: string;
	apellidos?: string;
	email?: string;
	prefijo?: string;
	telefono?: string;
	// Snapshot stored at booking time (kept even if the account is deleted)
	cliente_nombre?: string;
	cliente_apellidos?: string;
	cliente_email?: string;
	cliente_prefijo?: string;
	cliente_telefono?: string;
	cliente_idioma?: string;
	cliente_pais?: string;
}

export interface CodigoValido {
	codigo: string;
	tipo: 'porcentaje' | 'fijo';
	valor: number;
	acumulable_no_cancelable: boolean;
}

@Injectable({
	providedIn: 'root'
})
export class ReservasService {
	constructor(private http: HttpClient) { }

	getTodasReservas(): Observable<Reserva[]> {
		return this.http.get<Reserva[]>('/api/reservas');
	}

	getReservasPorEstado(estado: string): Observable<Reserva[]> {
		let params = new HttpParams().set('estado', estado);
		return this.http.get<Reserva[]>('/api/reservas', { params });
	}

	/** Whether a discount code applies to a stay; the booking checks it again when it is made. */
	validarCodigo(payload: { codigo: string; fechaInicio: string; fechaFin: string; tipo_tarifa: string; conDescuentoNoCancelable: boolean }): Observable<CodigoValido> {
		return this.http.post<CodigoValido>('/api/codigos/validar', payload);
	}

	enviarReserva(payload: any): Observable<any> {
		return this.http.post('/api/reservas', payload);
	}

	/** motivo, for cancellations: 'cliente' (fees apply) or 'titular' (full refund) */
	actualizarEstadoReserva(id: number, estado: string, motivo?: 'cliente' | 'titular'): Observable<any> {
		return this.http.put(`/api/reservas/${id}/estado`, { estado, motivo });
	}

	actualizarReserva(id: number, datos: any): Observable<any> {
		return this.http.put(`/api/reservas/${id}`, datos);
	}

	// The exact booking terms the guest accepted (admin only)
	getCondicionesAceptadas(id: number): Observable<{ codigo: string; condiciones_aceptadas: string; idioma: string; texto: string; creada: string }> {
		return this.http.get<any>(`/api/reservas/${id}/condiciones`);
	}

	reenviarConfirmacion(id: number): Observable<any> {
		return this.http.post(`/api/reservas/${id}/reenviar-confirmacion`, {});
	}


}
