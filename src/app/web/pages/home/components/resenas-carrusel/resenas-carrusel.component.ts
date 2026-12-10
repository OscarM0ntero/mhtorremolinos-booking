import { Component, ChangeDetectionStrategy, Input } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Resena } from '../../../../../services/resenas.service';

/* Guest reviews on the home page, copied from Booking.com. Each card still opens the reviews
   on Booking; the link under the carousel does the same and is the one reachable with the
   keyboard (the cards are skipped because the circular carousel clones some of them). */
@Component({
	selector: 'app-resenas-carrusel',
	standalone: false,
	templateUrl: './resenas-carrusel.component.html',
	styleUrls: ['./resenas-carrusel.component.scss'],
	changeDetection: ChangeDetectionStrategy.Eager,
})
export class ResenasCarruselComponent {
	@Input() resenas: Resena[] = [];

	readonly urlBooking = 'https://www.booking.com/hotel/es/m-amp-h-torremolinos.html?#tab-reviews';

	// PrimeNG breakpoints are max-width: three cards above 1100px, two down to 768px, then one
	readonly opciones = [
		{ breakpoint: '1100px', numVisible: 2, numScroll: 1 },
		{ breakpoint: '768px', numVisible: 1, numScroll: 1 },
	];

	private formatos = new Map<string, Intl.DateTimeFormat>();
	private paises = new Map<string, Intl.DisplayNames>();

	constructor(private translate: TranslateService) {}

	/* Some reviews come with "-" or "- -" as the negative text: it is Booking filler, not
	   a comment. Only text with at least one letter or number is rendered. */
	esTextoReal(texto: string | null | undefined): boolean {
		return !!texto && /[\p{L}\p{N}]/u.test(texto);
	}

	/* The country comes from Booking in English ("United Kingdom"). It is named in the
	   visitor's language from its ISO code, falling back to the stored name. */
	nombrePais(r: Resena): string {
		try {
			const idioma = this.idiomaIntl();
			let nombres = this.paises.get(idioma);
			if (!nombres) {
				nombres = new Intl.DisplayNames(idioma, { type: 'region' });
				this.paises.set(idioma, nombres);
			}
			return (r.iso && nombres.of(r.iso.toUpperCase())) || r.pais;
		} catch {
			return r.pais;
		}
	}

	/* The date of the stay is stored as Booking writes it in English ("14 July 2025"). It is
	   shown as month and year in the visitor's language, or not at all if it cannot be read. */
	fechaEstancia(texto: string | null | undefined): string {
		if (!texto) return '';
		const fecha = new Date(texto);
		if (isNaN(fecha.getTime())) return '';
		const idioma = this.idiomaIntl();
		let formato = this.formatos.get(idioma);
		if (!formato) {
			formato = new Intl.DateTimeFormat(idioma, { month: 'long', year: 'numeric' });
			this.formatos.set(idioma, formato);
		}
		return formato.format(fecha);
	}

	// Norwegian is 'no' in the app; Intl knows it as 'nb'
	private idiomaIntl(): string {
		const idioma = this.translate.currentLang() || 'es';
		return idioma === 'no' ? 'nb' : idioma;
	}
}
