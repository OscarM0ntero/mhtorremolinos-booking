import { Component, PLATFORM_ID, Inject, ViewEncapsulation, ViewChild, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Router, ActivatedRoute, NavigationStart, NavigationEnd, NavigationCancel, NavigationError } from '@angular/router';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from '../../../services/auth.service';
import { LoaderService } from '../../../services/loader.service';
import { SeoService } from '../../../services/seo.service';
import { IdiomaService } from '../../../services/idioma.service';
import { IDIOMA_PRINCIPAL, esIdioma, quitarPrefijo } from '../../../idiomas';
import { RecaptchaComponent } from 'ng-recaptcha-2';
import { environment } from '../../../../environments/environment';
import { Subject } from 'rxjs';
import { ConsentimientoService } from '../../../services/consentimiento.service';

@Component({
	selector: 'app-layout',
	standalone: false,
	templateUrl: './layout.component.html',
	styleUrls: ['./layout.component.scss', './pie.scss'],
	changeDetection: ChangeDetectionStrategy.Eager,
	encapsulation: ViewEncapsulation.None
})
export class LayoutComponent implements OnInit {
	@ViewChild('captchaRef') captchaRef!: RecaptchaComponent;
	tokenCaptcha: string = '';
	siteKey = environment.recaptchaSiteKey;
	captchaResuelto$ = new Subject<string>();

	currentYear = new Date().getFullYear();
	mobileMenuOpen = false;
	selectedLang = 'es';
	cargando = true;
	// The reCAPTCHA widget, and with it Google's script (~360 KB and third-party cookies),
	// only exists on the pages whose forms use it
	necesitaCaptcha = false;
	private readonly rutasConCaptcha = ['/book', '/contact', '/login'];
	// The footer's "Book" button is left out where the visitor is already booking, and the
	// whole block of links in the admin panel
	botonReservar = true;
	enPanel = false;
	private readonly rutasSinBoton = ['/book', '/booking', '/offer', '/login'];

	idiomas = [
		{ codigo: 'es', nombre: 'Español', bandera: 'assets/flags/spain.png' },
		{ codigo: 'en', nombre: 'English', bandera: 'assets/flags/greatBritain.png' },
		{ codigo: 'de', nombre: 'Deutsch', bandera: 'assets/flags/germany.png' },
		{ codigo: 'no', nombre: 'Norsk', bandera: 'assets/flags/norway.png' }
	];

	constructor(
		private router: Router,
		private authService: AuthService,
		private loader: LoaderService,
		seo: SeoService,
		public idioma: IdiomaService,
		public consentimiento: ConsentimientoService,
		route: ActivatedRoute,
		@Inject(PLATFORM_ID) private platformId: any
	) {
		// Title, description and canonical URL of each page. Started here, while the first
		// navigation is still activating, so it also catches that navigation's end.
		seo.iniciar();

		// The language comes from the address ("/de/..." is German, no prefix is Spanish). The
		// parameter is set by the language matcher of app-routing.module.ts, the parent of this
		// route. It emits at once, also on the server, so the page is rendered in its language.
		(route.parent ?? route).paramMap.subscribe(parametros => {
			const codigo = parametros.get('idioma');
			const idioma = esIdioma(codigo) ? codigo : IDIOMA_PRINCIPAL;
			this.idioma.aplicar(idioma);
			this.selectedLang = idioma;
		});

		// Both on the server and in the browser, so the server-rendered HTML already
		// matches (no widget outside the pages that need it)
		this.necesitaCaptcha = this.usaCaptcha(this.router.url);
		this.ajustarPie(this.router.url);
		this.router.events.subscribe(event => {
			if (event instanceof NavigationEnd) {
				this.necesitaCaptcha = this.usaCaptcha(event.urlAfterRedirects);
				this.ajustarPie(event.urlAfterRedirects);
			}
		});

		if (isPlatformBrowser(this.platformId)) {
			// Subscribe to the global loader state
			this.loader.cargando$.subscribe(valor => this.cargando = valor);

			// Navigation: show the loader briefly
			this.router.events.subscribe(event => {
				if (event instanceof NavigationStart) {
					this.loader.mostrar();
				}
				if (
					event instanceof NavigationEnd ||
					event instanceof NavigationCancel ||
					event instanceof NavigationError
				) {
					setTimeout(() => this.loader.ocultar(), 100);
				}
				if (event instanceof NavigationEnd) {
					document.body.classList.toggle('show-recaptcha', this.necesitaCaptcha);
				}
			});
		} else {
			// On the server there is no navigation or loader to wait for. Left as true, the
			// template rendered the spinner and NEVER the <router-outlet>, so the SSR HTML
			// came out without a single line of page content: Google only saw the navbar,
			// spinner and footer on every route. As false, the server renders the page.
			this.cargando = false;
		}
	}

	ngOnInit(): void {
		if (isPlatformBrowser(this.platformId)) {
			// Visitors who picked a language before the addresses had one kept it in
			// localStorage. It is moved to the cookie the server reads and, if they landed on a
			// Spanish address, they are taken to the same page in their language once.
			const anterior = localStorage.getItem('lang');
			if (anterior !== null) {
				localStorage.removeItem('lang');
				if (esIdioma(anterior) && !this.idioma.recordado()) {
					this.idioma.recordar(anterior);
					if (this.idioma.actual() === IDIOMA_PRINCIPAL && anterior !== IDIOMA_PRINCIPAL) {
						this.idioma.cambiar(anterior);
					}
				}
			}
		}
	}

	private usaCaptcha(url: string): boolean {
		return this.esAlguna(url, this.rutasConCaptcha);
	}

	// Whole segments: "/book" is not "/booking/:token", which used to load reCAPTCHA for nothing
	private esAlguna(url: string, rutas: string[]): boolean {
		const ruta = quitarPrefijo(url).split(/[?#]/)[0];
		return rutas.some(r => ruta === r || ruta.startsWith(r + '/'));
	}

	private ajustarPie(url: string): void {
		this.enPanel = this.esAlguna(url, ['/admin']);
		this.botonReservar = !this.esAlguna(url, this.rutasSinBoton);
	}

	cambiarIdioma(lang: string): void {
		if (esIdioma(lang)) this.idioma.cambiar(lang);
	}

	toggleMobileMenu() {
		this.mobileMenuOpen = !this.mobileMenuOpen;
	}

	closeMobileMenu() {
		this.mobileMenuOpen = false;
	}

	//Recaptcha
	verificarCaptcha(): void {
		this.captchaRef?.execute();
	}

	onCaptchaResuelto(token: string | null): void {
		if (!token) return;
		this.tokenCaptcha = token;
		this.captchaResuelto$.next(token);
	}

	resetCaptcha(): void {
		try {
			this.captchaRef?.reset();
		} catch (e) {
			console.warn('Could not reset reCAPTCHA:', e);
		}
	}

	get banderaActual(): string {
		const lang = this.idiomas.find(i => i.codigo === this.selectedLang);
		return lang ? lang.bandera : '';
	}

	// Access to the panel is only shown if there is already an administrator session.
	// Visitors see no login button; admins go in through /admin.
	get esAdmin(): boolean {
		return this.authService.isLoggedIn() && this.authService.getRol() === 'administrador';
	}

}
