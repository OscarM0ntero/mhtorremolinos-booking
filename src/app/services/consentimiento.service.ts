// Cookie consent.
//
// Google Analytics is NOT loaded until the visitor accepts it: it used to be placed
// directly in index.html and always ran, so a cookie notice on top of it
// would have been decorative (the tracking had already happened).
//
// reCAPTCHA is considered necessary: it only protects the booking and contact forms
// against automated submissions, it does not profile the visitor and is not used for advertising.
import { Injectable, Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { BehaviorSubject } from 'rxjs';

export type Consentimiento = 'aceptado' | 'rechazado' | null;

const CLAVE = 'consentimiento_cookies';
const ID_ANALYTICS = 'G-9D74D3NF4D';

@Injectable({ providedIn: 'root' })
export class ConsentimientoService {
	/** null until the visitor has decided: that is when the notice is shown */
	readonly decision$ = new BehaviorSubject<Consentimiento>(null);

	private analyticsCargado = false;

	constructor(@Inject(PLATFORM_ID) private platformId: Object) {
		if (!isPlatformBrowser(this.platformId)) return;

		const guardado = localStorage.getItem(CLAVE) as Consentimiento;
		if (guardado === 'aceptado' || guardado === 'rechazado') {
			this.decision$.next(guardado);
			if (guardado === 'aceptado') this.cargarAnalytics();
		}
	}

	aceptar(): void {
		this.guardar('aceptado');
		this.cargarAnalytics();
	}

	rechazar(): void {
		this.guardar('rechazado');
		this.borrarCookiesAnalytics();
	}

	/** Lets the visitor decide again from the legal page */
	reabrir(): void {
		if (isPlatformBrowser(this.platformId)) localStorage.removeItem(CLAVE);
		this.decision$.next(null);
	}

	private guardar(valor: Consentimiento): void {
		if (isPlatformBrowser(this.platformId) && valor) localStorage.setItem(CLAVE, valor);
		this.decision$.next(valor);
	}

	// Injects gtag.js only when there is consent
	private cargarAnalytics(): void {
		if (!isPlatformBrowser(this.platformId) || this.analyticsCargado) return;
		this.analyticsCargado = true;

		const script = document.createElement('script');
		script.async = true;
		script.src = `https://www.googletagmanager.com/gtag/js?id=${ID_ANALYTICS}`;
		document.head.appendChild(script);

		const w = window as any;
		w.dataLayer = w.dataLayer || [];
		w.gtag = function () { w.dataLayer.push(arguments); };
		w.gtag('js', new Date());
		w.gtag('config', ID_ANALYTICS);
	}

	// If the visitor rejects after having accepted, the cookies already set are cleared
	private borrarCookiesAnalytics(): void {
		if (!isPlatformBrowser(this.platformId)) return;
		const dominio = location.hostname.replace(/^www\./, '');
		for (const cookie of document.cookie.split(';')) {
			const nombre = cookie.split('=')[0].trim();
			if (!nombre.startsWith('_ga') && !nombre.startsWith('_gid')) continue;
			for (const d of [location.hostname, `.${dominio}`]) {
				document.cookie = `${nombre}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=${d}`;
			}
			document.cookie = `${nombre}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
		}
	}
}
