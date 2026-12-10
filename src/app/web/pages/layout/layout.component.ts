import { Component, PLATFORM_ID, Inject, ViewEncapsulation, ViewChild, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Router, NavigationStart, NavigationEnd, NavigationCancel, NavigationError } from '@angular/router';
import { isPlatformBrowser } from '@angular/common';
import { TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../services/auth.service';
import { LoaderService } from '../../../services/loader.service';
import { SeoService } from '../../../services/seo.service';
import { RecaptchaComponent } from 'ng-recaptcha-2';
import { environment } from '../../../../environments/environment';
import { Subject } from 'rxjs';

@Component({
	selector: 'app-layout',
	standalone: false,
	templateUrl: './layout.component.html',
	styleUrls: ['./layout.component.scss'],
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
	private readonly rutasConCaptcha = ['/reservar', '/contacto', '/iniciar-sesion'];

	idiomas = [
		{ codigo: 'es', nombre: 'Español', bandera: 'assets/flags/spain.png' },
		{ codigo: 'en', nombre: 'English', bandera: 'assets/flags/greatBritain.png' },
		{ codigo: 'de', nombre: 'Deutsch', bandera: 'assets/flags/germany.png' },
		{ codigo: 'no', nombre: 'Norsk', bandera: 'assets/flags/norway.png' }
	];

	constructor(
		private router: Router,
		private translate: TranslateService,
		private authService: AuthService,
		private loader: LoaderService,
		seo: SeoService,
		@Inject(PLATFORM_ID) private platformId: any
	) {
		// Title, description and canonical URL of each page. Started here, while the first
		// navigation is still activating, so it also catches that navigation's end.
		seo.iniciar();

		// Both on the server and in the browser, so the server-rendered HTML already
		// matches (no widget outside the pages that need it)
		this.necesitaCaptcha = this.usaCaptcha(this.router.url);
		this.router.events.subscribe(event => {
			if (event instanceof NavigationEnd) {
				this.necesitaCaptcha = this.usaCaptcha(event.urlAfterRedirects);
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
			// Priority: manually chosen language > browser language > English
			// The SSR has already rendered the page in Spanish and its translations travel in the HTML,
			// so there is nothing to hide here: if the chosen language is another one, the visitor
			// sees Spanish for an instant while their .json downloads, and then it switches.
			const lang = localStorage.getItem('lang') || this.detectarIdiomaNavegador();
			this.translate.use(lang);
			this.selectedLang = lang;
		}
	}

	private usaCaptcha(url: string): boolean {
		return this.rutasConCaptcha.some(r => url.includes(r));
	}

	// Returns the supported language that best matches the browser preferences
	private detectarIdiomaNavegador(): string {
		const soportados = ['es', 'en', 'de', 'no'];
		const candidatos = navigator.languages?.length ? navigator.languages : [navigator.language];
		for (const candidato of candidatos) {
			if (!candidato) continue;
			let base = candidato.toLowerCase().split('-')[0];
			if (base === 'nb' || base === 'nn') base = 'no'; // written variants of Norwegian
			if (soportados.includes(base)) return base;
		}
		return 'en';
	}


	cambiarIdioma(lang: string): void {
		this.selectedLang = lang;
		localStorage.setItem('lang', lang);
		this.translate.use(lang);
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
