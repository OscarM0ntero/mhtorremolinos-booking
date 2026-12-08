import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../../services/auth.service';
import { TranslateService } from '@ngx-translate/core';
import { LayoutComponent } from '../../layout/layout.component';

@Component({
	selector: 'app-login-menu',
	standalone: false,
	templateUrl: './login-menu.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './login-menu.component.scss'
})
export class LoginMenuComponent implements OnInit, OnDestroy {
	email = '';
	contrasena = '';
	error = '';

	// The captcha lives in the layout and notifies through this Subject when it is solved.
	// The subscription must be released on leaving: the Subject is shared by booking and contact.
	private suscripcionCaptcha?: Subscription;

	constructor(
		private http: HttpClient,
		private router: Router,
		private auth: AuthService,
		private snackBar: MatSnackBar,
		private translate: TranslateService,
		public layout: LayoutComponent
	) { }

	ngOnInit(): void {
		this.suscripcionCaptcha = this.layout.captchaResuelto$.subscribe(() => this.login());
	}

	ngOnDestroy(): void {
		this.suscripcionCaptcha?.unsubscribe();
	}

	// Triggers the captcha; once solved, login() is called with the token
	verificarCaptcha(): void {
		this.layout.captchaRef?.execute();
	}

	// Sends the credentials to the login endpoint
	private login(): void {
		this.http.post<{ token: string }>('/api/login', {
			email: this.email,
			contrasena: this.contrasena,
			recaptcha: this.layout.tokenCaptcha
		}).subscribe({
			next: res => {
				localStorage.setItem('token', res.token);
				this.layout.tokenCaptcha = '';
				this.layout.resetCaptcha();

				// There is no customer panel any more: only administrators have somewhere to go
				const rol = this.auth.getRol();
				this.router.navigate([rol === 'administrador' ? '/admin' : '/']);
			},
			error: () => {
				this.layout.tokenCaptcha = '';
				this.layout.resetCaptcha();
				this.snackBar.open(this.translate.instant('SNACKBAR.LOGIN-DATA-ERROR'), undefined, {
					duration: 3000,
					panelClass: ['snackbar-error']
				});
			}

		});
	}
}
