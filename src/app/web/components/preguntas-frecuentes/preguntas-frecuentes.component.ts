import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ConfiguracionService } from '../../../services/configuracion.service';
import { IdiomaService } from '../../../services/idioma.service';

/**
 * Frequently asked questions shown under the booking form. The answers that depend on the
 * settings (check-in time, minimum stay, pet supplement, cancellation) read them from the same
 * public settings the form uses, so they never contradict it.
 */
@Component({
	selector: 'app-preguntas-frecuentes',
	standalone: false,
	templateUrl: './preguntas-frecuentes.component.html',
	styleUrl: './preguntas-frecuentes.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class PreguntasFrecuentesComponent implements OnInit {
	// Same defaults as the booking form, used until (or if) the settings arrive
	valores = {
		checkin: '16:00', checkout: '11:00', minNoches: 4, maxNoches: 60, maxCancelable: 30,
		mascota: 10, dias: 30, comision: 2
	};

	readonly preguntas = ['CHECKIN', 'ARRIVAL', 'PARKING', 'PET', 'BABY', 'POOL', 'WINTER', 'STAY', 'CANCEL', 'DIRECT'];

	constructor(
		private configuracion: ConfiguracionService,
		public idioma: IdiomaService,
		private cdr: ChangeDetectorRef
	) { }

	ngOnInit(): void {
		const leer = (clave: string) => this.configuracion.getValor(clave).pipe(
			map(c => c?.valor ?? null),
			catchError(() => of(null))
		);
		forkJoin({
			checkin: leer('hora_checkin'), checkout: leer('hora_checkout'),
			minNoches: leer('min_noches'), maxNoches: leer('max_noches'), maxCancelable: leer('max_noches_cancelable'),
			mascota: leer('precio_mascota'), dias: leer('dias_cancelacion'), comision: leer('comision_cancelacion')
		}).subscribe(v => {
			const num = (s: string | null, d: number) => (s !== null && !isNaN(Number(s)) ? Number(s) : d);
			this.valores = {
				checkin: v.checkin || this.valores.checkin,
				checkout: v.checkout || this.valores.checkout,
				minNoches: num(v.minNoches, this.valores.minNoches),
				maxNoches: num(v.maxNoches, this.valores.maxNoches),
				maxCancelable: num(v.maxCancelable, this.valores.maxCancelable),
				mascota: num(v.mascota, this.valores.mascota),
				dias: num(v.dias, this.valores.dias),
				comision: num(v.comision, this.valores.comision)
			};
			this.cdr.markForCheck();
		});
	}
}
