import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CodigoDescuento, CodigosService } from '../../../../../services/codigos.service';

/**
 * Discount codes of the admin panel: create, edit, deactivate and see how much each one has
 * been used. A code takes a percentage or a fixed amount off the accommodation (never off the
 * pet supplement). It always works with the non-refundable rate, and with the flexible one only
 * when it is marked for it.
 */
@Component({
	selector: 'app-admin-codigos-manager',
	standalone: false,
	templateUrl: './admin-codigos-manager.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './admin-codigos-manager.component.scss'
})
export class AdminCodigosManagerComponent implements OnInit {
	codigos: CodigoDescuento[] = [];
	editando: CodigoDescuento | null = null;
	creando = false;
	guardando = false;
	form: CodigoDescuento = this.formVacio();
	/** The two date ranges as the range pickers edit them; saved as YYYY-MM-DD */
	fechas: { usoDesde: Date | null; usoHasta: Date | null; estanciaDesde: Date | null; estanciaHasta: Date | null } = this.fechasDe(null);

	constructor(private codigosService: CodigosService, private snackBar: MatSnackBar) { }

	ngOnInit(): void {
		this.cargar();
	}

	cargar(): void {
		this.codigosService.listar().subscribe({
			next: (data) => { this.codigos = data; },
			error: () => this.aviso('Error al cargar los códigos', true)
		});
	}

	nuevo(): void {
		this.creando = true;
		this.editando = null;
		this.form = this.formVacio();
		this.fechas = this.fechasDe(null);
	}

	editar(c: CodigoDescuento): void {
		this.editando = c;
		this.creando = false;
		this.form = {
			...c,
			valor: Number(c.valor),
			valido_cancelable: !!c.valido_cancelable,
			activo: !!c.activo
		};
		this.fechas = this.fechasDe(c);
	}

	guardar(): void {
		const datos: CodigoDescuento = {
			...this.form,
			codigo: (this.form.codigo || '').trim().toUpperCase(),
			valido_desde: this.aTexto(this.fechas.usoDesde),
			valido_hasta: this.aTexto(this.fechas.usoHasta),
			estancia_desde: this.aTexto(this.fechas.estanciaDesde),
			estancia_hasta: this.aTexto(this.fechas.estanciaHasta),
			min_noches: this.form.min_noches || null,
			max_usos: this.form.max_usos || null
		};
		this.guardando = true;
		const peticion = this.editando?.id_codigo
			? this.codigosService.actualizar(this.editando.id_codigo, datos)
			: this.codigosService.crear(datos);
		peticion.subscribe({
			next: () => {
				this.guardando = false;
				this.aviso(this.editando ? 'Código actualizado' : 'Código creado');
				this.cancelar();
				this.cargar();
			},
			error: (err) => {
				this.guardando = false;
				this.aviso(err?.error?.error || 'Error al guardar el código', true);
			}
		});
	}

	alternarActivo(c: CodigoDescuento): void {
		if (!c.id_codigo) return;
		this.codigosService.actualizar(c.id_codigo, { ...c, activo: !c.activo }).subscribe({
			next: () => this.cargar(),
			error: (err) => this.aviso(err?.error?.error || 'Error al cambiar el código', true)
		});
	}

	eliminar(c: CodigoDescuento): void {
		if (!c.id_codigo || !confirm(`¿Eliminar el código ${c.codigo}?`)) return;
		this.codigosService.eliminar(c.id_codigo).subscribe({
			next: () => { this.aviso('Código eliminado'); this.cargar(); },
			error: (err) => this.aviso(err?.error?.error || 'Error al eliminar el código', true)
		});
	}

	cancelar(): void {
		this.editando = null;
		this.creando = false;
		this.form = this.formVacio();
	}

	descuentoTexto(c: CodigoDescuento): string {
		const valor = Number(c.valor);
		return c.tipo === 'fijo' ? `${valor.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €` : `${valor} %`;
	}

	/** "1/06/2027 – 30/09/2027", "desde 1/06/2027", "hasta …" or "siempre". */
	rango(desde: string | null, hasta: string | null): string {
		const f = (d: string) => d.split('-').reverse().join('/');
		if (desde && hasta) return `${f(desde)} – ${f(hasta)}`;
		if (desde) return `desde ${f(desde)}`;
		if (hasta) return `hasta ${f(hasta)}`;
		return 'sin límite';
	}

	get valido(): boolean {
		const v = Number(this.form.valor);
		return !!this.form.codigo?.trim() && /^[A-Za-z0-9-]{3,30}$/.test(this.form.codigo.trim())
			&& v > 0 && (this.form.tipo === 'fijo' || v <= 100);
	}

	private aviso(texto: string, error = false): void {
		this.snackBar.open(texto, undefined, { duration: 3500, panelClass: [error ? 'snackbar-error' : 'snackbar-success'] });
	}

	private fechasDe(c: CodigoDescuento | null) {
		const d = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00`) : null);
		return { usoDesde: d(c?.valido_desde), usoHasta: d(c?.valido_hasta), estanciaDesde: d(c?.estancia_desde), estanciaHasta: d(c?.estancia_hasta) };
	}

	/** Local calendar day as YYYY-MM-DD, or null */
	private aTexto(d: Date | null): string | null {
		if (!d || isNaN(d.getTime())) return null;
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	}

	private formVacio(): CodigoDescuento {
		return {
			codigo: '', campana: '', tipo: 'porcentaje', valor: 10,
			valido_desde: null, valido_hasta: null, estancia_desde: null, estancia_hasta: null,
			min_noches: null, max_usos: null, valido_cancelable: false, activo: true
		};
	}
}
