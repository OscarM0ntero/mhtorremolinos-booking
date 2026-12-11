// Countries for the phone field: ISO 3166 code and international dialling code. Names are not
// stored here: they come from Intl.DisplayNames in the visitor's language.
// When several countries share a code, the first one listed is the one chosen for a stored code.

export interface PaisTelefono {
	iso: string;
	codigo: string;
}

const LISTA: [string, string][] = [
	['US', '+1'], ['CA', '+1'], ['AG', '+1'], ['BS', '+1'], ['BB', '+1'], ['DM', '+1'], ['DO', '+1'],
	['GD', '+1'], ['JM', '+1'], ['KN', '+1'], ['LC', '+1'], ['VC', '+1'], ['TT', '+1'], ['PR', '+1'],
	['RU', '+7'], ['KZ', '+7'],
	['EG', '+20'], ['ZA', '+27'], ['GR', '+30'], ['NL', '+31'], ['BE', '+32'], ['FR', '+33'], ['ES', '+34'],
	['HU', '+36'], ['IT', '+39'], ['RO', '+40'], ['CH', '+41'], ['AT', '+43'], ['GB', '+44'], ['DK', '+45'],
	['SE', '+46'], ['NO', '+47'], ['PL', '+48'], ['DE', '+49'],
	['PE', '+51'], ['MX', '+52'], ['CU', '+53'], ['AR', '+54'], ['BR', '+55'], ['CL', '+56'], ['CO', '+57'],
	['VE', '+58'], ['MY', '+60'], ['AU', '+61'], ['ID', '+62'], ['PH', '+63'], ['NZ', '+64'], ['SG', '+65'],
	['TH', '+66'], ['JP', '+81'], ['KR', '+82'], ['VN', '+84'], ['CN', '+86'], ['TR', '+90'], ['IN', '+91'],
	['PK', '+92'], ['AF', '+93'], ['LK', '+94'], ['MM', '+95'], ['IR', '+98'],
	['SS', '+211'], ['MA', '+212'], ['DZ', '+213'], ['TN', '+216'], ['LY', '+218'], ['GM', '+220'],
	['SN', '+221'], ['MR', '+222'], ['ML', '+223'], ['GN', '+224'], ['CI', '+225'], ['BF', '+226'],
	['NE', '+227'], ['TG', '+228'], ['BJ', '+229'], ['MU', '+230'], ['LR', '+231'], ['SL', '+232'],
	['GH', '+233'], ['NG', '+234'], ['TD', '+235'], ['CF', '+236'], ['CM', '+237'], ['CV', '+238'],
	['ST', '+239'], ['GQ', '+240'], ['GA', '+241'], ['CG', '+242'], ['CD', '+243'], ['AO', '+244'],
	['GW', '+245'], ['SC', '+248'], ['SD', '+249'], ['RW', '+250'], ['ET', '+251'], ['SO', '+252'],
	['DJ', '+253'], ['KE', '+254'], ['TZ', '+255'], ['UG', '+256'], ['BI', '+257'], ['MZ', '+258'],
	['ZM', '+260'], ['MG', '+261'], ['ZW', '+263'], ['NA', '+264'], ['MW', '+265'], ['LS', '+266'],
	['BW', '+267'], ['SZ', '+268'], ['KM', '+269'], ['ER', '+291'], ['AW', '+297'], ['FO', '+298'],
	['GL', '+299'],
	['GI', '+350'], ['PT', '+351'], ['LU', '+352'], ['IE', '+353'], ['IS', '+354'], ['AL', '+355'],
	['MT', '+356'], ['CY', '+357'], ['FI', '+358'], ['BG', '+359'], ['LT', '+370'], ['LV', '+371'],
	['EE', '+372'], ['MD', '+373'], ['AM', '+374'], ['BY', '+375'], ['AD', '+376'], ['MC', '+377'],
	['SM', '+378'], ['UA', '+380'], ['RS', '+381'], ['ME', '+382'], ['XK', '+383'], ['HR', '+385'],
	['SI', '+386'], ['BA', '+387'], ['MK', '+389'], ['CZ', '+420'], ['SK', '+421'], ['LI', '+423'],
	['BZ', '+501'], ['GT', '+502'], ['SV', '+503'], ['HN', '+504'], ['NI', '+505'], ['CR', '+506'],
	['PA', '+507'], ['HT', '+509'], ['BO', '+591'], ['GY', '+592'], ['EC', '+593'], ['PY', '+595'],
	['SR', '+597'], ['UY', '+598'], ['CW', '+599'],
	['TL', '+670'], ['BN', '+673'], ['NR', '+674'], ['PG', '+675'], ['TO', '+676'], ['SB', '+677'],
	['VU', '+678'], ['FJ', '+679'], ['PW', '+680'], ['WS', '+685'], ['KI', '+686'], ['TV', '+688'],
	['FM', '+691'], ['MH', '+692'],
	['HK', '+852'], ['MO', '+853'], ['KH', '+855'], ['LA', '+856'], ['BD', '+880'], ['TW', '+886'],
	['MV', '+960'], ['LB', '+961'], ['JO', '+962'], ['SY', '+963'], ['IQ', '+964'], ['KW', '+965'],
	['SA', '+966'], ['YE', '+967'], ['OM', '+968'], ['PS', '+970'], ['AE', '+971'], ['IL', '+972'],
	['BH', '+973'], ['QA', '+974'], ['BT', '+975'], ['MN', '+976'], ['NP', '+977'],
	['TJ', '+992'], ['TM', '+993'], ['AZ', '+994'], ['GE', '+995'], ['KG', '+996'], ['UZ', '+998']
];

export const PAISES_TELEFONO: PaisTelefono[] = LISTA.map(([iso, codigo]) => ({ iso, codigo }));

/** Shown first, before the full list: where most guests come from. */
export const PAISES_HABITUALES = ['ES', 'GB', 'NO', 'DE', 'NL', 'FR', 'SE', 'DK', 'BE', 'IE', 'IT', 'US'];

/** Default code for each language of the site, until the visitor picks one. */
const PREFIJO_POR_IDIOMA: Record<string, string> = { es: '+34', en: '+44', de: '+49', no: '+47' };

export function prefijoPorIdioma(idioma: string | null | undefined): string {
	return PREFIJO_POR_IDIOMA[idioma ?? ''] ?? '+34';
}

/** First country with that code (see the note at the top), or undefined. */
export function paisDePrefijo(prefijo: string): PaisTelefono | undefined {
	return PAISES_TELEFONO.find(p => p.codigo === prefijo);
}

/**
 * A number typed or pasted with its code ("+47 912 34 567", "0049 151 ...") is split into the code
 * and the rest. Returns null when the text does not start with an international code.
 */
export function separarPrefijo(texto: string): { prefijo: string; resto: string } | null {
	const limpio = texto.trim();
	const internacional = limpio.startsWith('+') ? limpio.slice(1) : limpio.startsWith('00') ? limpio.slice(2) : null;
	if (internacional === null) return null;
	const digitos = internacional.replace(/\D/g, '');
	// Longest code first: +1 must not win over +1xxx-style codes, nor +35 over +351
	for (let largo = 4; largo >= 1; largo--) {
		const prefijo = '+' + digitos.slice(0, largo);
		if (digitos.length > largo && PAISES_TELEFONO.some(p => p.codigo === prefijo)) {
			// Keep the visitor's own spacing in the rest of the number
			let quedan = largo;
			let i = 0;
			while (quedan > 0 && i < internacional.length) {
				if (/\d/.test(internacional[i])) quedan--;
				i++;
			}
			return { prefijo, resto: internacional.slice(i).replace(/^[\s\-.)]+/, '') };
		}
	}
	return null;
}
