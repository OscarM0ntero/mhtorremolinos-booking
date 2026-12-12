// Google Analytics: where it runs, and the paid bookings.
//
// Only ConsentimientoService calls permitir() and retirar(), as the visitor accepts or rejects the cookies.
import { Injectable, Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { quitarPrefijo } from '../idiomas';

const ID_ANALYTICS = 'G-9D74D3NF4D';
const CLAVE_PAGO = 'pagoPendiente';

// Pages whose address carries the token of a booking or an offer, which is all it takes to open it
const CON_TOKEN = /^\/(booking|reserva|offer)\//;

/* Analytics never runs on the pages with a token. Telling it a cleaned address is not enough:
   gtag.js reads the real one by itself, for the previous page of the next page view and for the
   conversion requests of a purchase. So it is not loaded until the visitor reaches another page,
   and if it was already loaded it stays off from a page with a token until the next page load. */
@Injectable({ providedIn: 'root' })
export class AnaliticaService {
	private permitida = false;
	private cargada = false;
	private escuchando = false;
	private vistoToken = false;
	private readonly navegador: boolean;

	constructor(private router: Router, @Inject(PLATFORM_ID) platformId: object) {
		this.navegador = isPlatformBrowser(platformId);
	}

	/** The visitor accepts the analytics cookies. */
	permitir(): void {
		if (!this.navegador || this.permitida) return;
		this.permitida = true;
		if (this.cargada && !this.vistoToken) this.apagar(false); // rejected and accepted again
		this.escuchar();
		this.cargar();
	}

	/** The visitor rejects them, maybe after having accepted: nothing else is sent. */
	retirar(): void {
		if (!this.navegador) return;
		this.permitida = false;
		this.apagar(true);
	}

	private escuchar(): void {
		if (this.escuchando) return;
		this.escuchando = true;
		// Before gtag.js sees the new address: it sends a page view as soon as it changes. The
		// router learns about the back button later than gtag.js does, hence the popstate.
		window.addEventListener('popstate', () => this.apagarSiToken(location.href), true);
		this.router.events.subscribe(e => {
			if (e instanceof NavigationStart) this.apagarSiToken(e.url);
			if (e instanceof NavigationEnd) this.cargar();
		});
	}

	/* A payment is about to start in Stripe. The amount is kept in this tab, with a random
	   identifier that says nothing about the booking, until the guest comes back. */
	anotarPago(importe: number): void {
		if (!this.navegador) return;
		const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
		sessionStorage.setItem(CLAVE_PAGO, JSON.stringify({ id, importe }));
	}

	/** The guest came back from Stripe without paying. */
	olvidarPago(): void {
		if (this.navegador) sessionStorage.removeItem(CLAVE_PAGO);
	}

	/* The guest came back from Stripe having paid. Counted once: reloading the page, or typing its
	   address, finds no payment noted down. Sends the amount and nothing about the guest. */
	pagoCompletado(): void {
		if (!this.navegador) return;
		const guardado = sessionStorage.getItem(CLAVE_PAGO);
		this.olvidarPago();
		if (!guardado || !this.permitida || !this.cargada) return;
		const { id, importe } = JSON.parse(guardado);
		(window as any).gtag('event', 'purchase', { transaction_id: id, value: importe, currency: 'EUR' });
	}

	private cargar(): void {
		if (!this.permitida || this.cargada || this.llevaToken(location.href)) return;
		this.cargada = true;
		this.apagar(false);

		const w = window as any;
		w.dataLayer = w.dataLayer || [];
		w.gtag = function () { w.dataLayer.push(arguments); };
		// The page the visitor comes from may be one with a token
		if (document.referrer && this.llevaToken(document.referrer)) w.gtag('set', { page_referrer: location.origin });
		w.gtag('js', new Date());
		w.gtag('config', ID_ANALYTICS);

		const script = document.createElement('script');
		script.async = true;
		script.src = `https://www.googletagmanager.com/gtag/js?id=${ID_ANALYTICS}`;
		document.head.appendChild(script);
	}

	private apagarSiToken(url: string): void {
		if (!this.cargada || !this.llevaToken(url)) return;
		this.vistoToken = true;
		this.apagar(true);
	}

	// Google's own switch: while it is true, gtag.js sends nothing
	private apagar(apagada: boolean): void {
		(window as any)[`ga-disable-${ID_ANALYTICS}`] = apagada;
	}

	private llevaToken(url: string): boolean {
		return CON_TOKEN.test(quitarPrefijo(new URL(url, location.origin).pathname));
	}
}
