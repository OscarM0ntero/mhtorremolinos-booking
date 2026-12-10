import {
	ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { PAISES_HABITUALES, PAISES_TELEFONO, PaisTelefono, paisDePrefijo } from '../../../shared/paises-telefono';

interface OpcionPais extends PaisTelefono {
	nombre: string;
	// Name in the page language and in English, lower case and without accents, for the search
	clave: string;
}

/**
 * Country code of a phone number: a field that shows "NO +47" and, when focused, a list of
 * countries with their names in the visitor's language that can be searched by name, ISO code or
 * number. It replaces a select with 115 bare codes.
 */
@Component({
	selector: 'app-selector-pais',
	standalone: false,
	templateUrl: './selector-pais.component.html',
	changeDetection: ChangeDetectionStrategy.Eager
})
export class SelectorPaisComponent implements OnInit, OnChanges, OnDestroy {
	@Input() prefijo = '+34';
	@Output() prefijoChange = new EventEmitter<string>();
	@Input() idCampo = 'prefijo';

	pais: OpcionPais | undefined;
	// What the input holds: the chosen country, or the text being typed
	valor: OpcionPais | string | undefined;
	busqueda = '';
	habituales: OpcionPais[] = [];
	todas: OpcionPais[] = [];

	private suscripcion?: Subscription;

	constructor(private translate: TranslateService) { }

	ngOnInit(): void {
		this.construir();
		this.suscripcion = this.translate.onLangChange.subscribe(() => this.construir());
	}

	ngOnChanges(cambios: SimpleChanges): void {
		if (cambios['prefijo'] && this.todas.length && this.pais?.codigo !== this.prefijo) {
			this.ponerPais(this.opcionDe(this.prefijo));
		}
	}

	ngOnDestroy(): void {
		this.suscripcion?.unsubscribe();
	}

	private construir(): void {
		const idioma = this.translate.currentLang() || 'es';
		const nombres = this.nombresEn(idioma === 'no' ? 'nb' : idioma);
		const ingles = this.nombresEn('en');
		this.todas = PAISES_TELEFONO
			.map(p => {
				const nombre = nombres(p.iso);
				return { ...p, nombre, clave: normalizar(`${nombre} ${ingles(p.iso)}`) };
			})
			.sort((a, b) => a.nombre.localeCompare(b.nombre, idioma));
		this.habituales = PAISES_HABITUALES
			.map(iso => this.todas.find(o => o.iso === iso))
			.filter((o): o is OpcionPais => !!o);
		// Keep the same country (two countries can share a code) with its name in the new language
		const actual = this.pais ? this.todas.find(o => o.iso === this.pais!.iso) : this.opcionDe(this.prefijo);
		this.ponerPais(actual);
	}

	private nombresEn(idioma: string): (iso: string) => string {
		try {
			const n = new Intl.DisplayNames([idioma], { type: 'region' });
			return (iso: string) => n.of(iso) ?? iso;
		} catch {
			return (iso: string) => iso;
		}
	}

	private opcionDe(prefijo: string): OpcionPais | undefined {
		const pais = paisDePrefijo(prefijo);
		return pais ? this.todas.find(o => o.iso === pais.iso) : undefined;
	}

	private ponerPais(opcion: OpcionPais | undefined): void {
		this.pais = opcion;
		this.valor = opcion;
		this.busqueda = '';
	}

	/** Countries matching what is typed, or null to show the full list in two groups. */
	get encontradas(): OpcionPais[] | null {
		const q = normalizar(this.busqueda);
		if (!q) return null;
		const digitos = q.replace(/^\+|^00/, '');
		if (/^\d+$/.test(digitos)) {
			return this.todas.filter(o => o.codigo.slice(1).startsWith(digitos));
		}
		const resultado = this.todas.filter(o => o.clave.includes(q) || o.iso.toLowerCase() === q);
		// Names that start with the text first: "ale" → Alemania before Guatemala
		return resultado.sort((a, b) => Number(!a.clave.startsWith(q)) - Number(!b.clave.startsWith(q)));
	}

	mostrar = (v: OpcionPais | string | null | undefined): string =>
		typeof v === 'string' ? v : v ? `${v.iso} ${v.codigo}` : '';

	alEscribir(texto: OpcionPais | string): void {
		this.valor = texto;
		if (typeof texto === 'string') this.busqueda = texto;
	}

	alEnfocar(evento: FocusEvent): void {
		this.busqueda = '';
		(evento.target as HTMLInputElement).select();
	}

	elegir(opcion: OpcionPais): void {
		this.ponerPais(opcion);
		this.prefijo = opcion.codigo;
		this.prefijoChange.emit(opcion.codigo);
	}

	/** Leaving the field without choosing puts back the country that was there. */
	alSalir(): void {
		if (typeof this.valor === 'string') this.ponerPais(this.pais);
	}
}

function normalizar(texto: string): string {
	return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
