import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NuevaOferta, Oferta, OfertasService } from '../../../../../services/ofertas.service';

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

	constructor(private ofertasService: OfertasService, private snackBar: MatSnackBar) { }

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
		navigator.clipboard?.writeText(url).then(
			() => this.aviso(texto),
			() => this.aviso(url)
		);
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
