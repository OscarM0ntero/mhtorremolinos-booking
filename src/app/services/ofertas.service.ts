import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

/** A custom offer as the admin panel lists it. Dates are YYYY-MM-DD. */
export interface Oferta {
	id_oferta: number;
	fecha_inicio: string;
	fecha_fin: string;
	precio_total: number;
	mascota_permitida: number | boolean;
	precio_mascota: number;
	tipo_tarifa: 'cancelable' | 'no_cancelable';
	condiciones: string | null;
	cliente_nombre: string | null;
	cliente_email: string | null;
	idioma: string;
	caduca: string;
	estado: 'pendiente' | 'pagada' | 'caducada' | 'anulada';
	id_reserva: number | null;
	enviada: string | null;
	creada: string;
	url: string;
	reserva_codigo?: string | null;
	reserva_nombre?: string | null;
	reserva_apellidos?: string | null;
}

/** What the panel sends to create one */
export interface NuevaOferta {
	fecha_inicio: string;
	fecha_fin: string;
	precio_total: number | null;
	mascota_permitida: boolean;
	precio_mascota: number | null;
	tipo_tarifa: 'cancelable' | 'no_cancelable';
	condiciones: string;
	cliente_nombre: string;
	cliente_email: string;
	idioma: string;
	dias_validez: number;
}

/** What the guest sees on /offer/:token */
export interface OfertaPublica {
	fecha_inicio: string;
	fecha_fin: string;
	noches: number;
	precio_total: number;
	mascota_permitida: boolean;
	precio_mascota: number;
	tipo_tarifa: 'cancelable' | 'no_cancelable';
	fecha_limite_cancelacion: string | null;
	comision_cancelacion_pct: number;
	iva_pct: number;
	condiciones: string | null;
	cliente_nombre: string | null;
	cliente_email: string | null;
	idioma: string;
	caduca: string;
	estado: 'pendiente' | 'pagada' | 'caducada' | 'anulada';
	token_reserva: string | null;
}

@Injectable({ providedIn: 'root' })
export class OfertasService {
	constructor(private http: HttpClient) { }

	listar(): Observable<Oferta[]> {
		return this.http.get<Oferta[]>('/api/ofertas');
	}

	crear(oferta: NuevaOferta): Observable<{ id_oferta: number; url: string }> {
		return this.http.post<{ id_oferta: number; url: string }>('/api/ofertas', oferta);
	}

	enviar(id: number): Observable<unknown> {
		return this.http.post(`/api/ofertas/${id}/enviar`, {});
	}

	anular(id: number): Observable<unknown> {
		return this.http.post(`/api/ofertas/${id}/anular`, {});
	}

	publica(token: string): Observable<OfertaPublica> {
		return this.http.get<OfertaPublica>(`/api/ofertas/publica/${token}`);
	}

	reservar(token: string, datos: unknown): Observable<{ url: string }> {
		return this.http.post<{ url: string }>(`/api/ofertas/publica/${token}/reservar`, datos);
	}
}
