import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

/** A discount code as the admin panel edits it. Dates are YYYY-MM-DD or null. */
export interface CodigoDescuento {
	id_codigo?: number;
	codigo: string;
	campana: string | null;
	tipo: 'porcentaje' | 'fijo';
	valor: number;
	valido_desde: string | null;
	valido_hasta: string | null;
	estancia_desde: string | null;
	estancia_hasta: string | null;
	min_noches: number | null;
	max_usos: number | null;
	acumulable_no_cancelable: boolean | number;
	activo: boolean | number;
	// Only in the list: bookings that used it, euros taken off and euros booked with it
	usos?: number;
	total_descontado?: number;
	total_reservado?: number;
}

@Injectable({ providedIn: 'root' })
export class CodigosService {
	constructor(private http: HttpClient) { }

	listar(): Observable<CodigoDescuento[]> {
		return this.http.get<CodigoDescuento[]>('/api/codigos');
	}

	crear(codigo: CodigoDescuento): Observable<{ id_codigo: number }> {
		return this.http.post<{ id_codigo: number }>('/api/codigos', codigo);
	}

	actualizar(id: number, codigo: CodigoDescuento): Observable<unknown> {
		return this.http.put(`/api/codigos/${id}`, codigo);
	}

	eliminar(id: number): Observable<unknown> {
		return this.http.delete(`/api/codigos/${id}`);
	}
}
