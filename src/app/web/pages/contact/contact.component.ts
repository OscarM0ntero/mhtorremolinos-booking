import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { NgForm } from '@angular/forms';
import { ContenidoWebService } from '../../../services/contenido-web.service';
import { ContenidoService } from '../../../services/contenido.service';
import { TranslateService } from '@ngx-translate/core';
import { ContenidoBaseComponent } from '../../../shared/contenido-base.component';
import { ImagenesService } from '../../../services/imagenes.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ContactService } from '../../../services/contact.service';
import { prefijoPorIdioma } from '../../../shared/paises-telefono';
import { LayoutComponent } from '../layout/layout.component';
import { IdiomaService } from '../../../services/idioma.service';
import { ConfiguracionService } from '../../../services/configuracion.service';

// Shown until a photo is uploaded for the contact page in /admin/imagenes/contacto
const FOTO_POR_DEFECTO = { src: '/assets/og/m-h-torremolinos.jpg', srcset: null as string | null, alt: '' };

@Component({
	selector: 'app-contact',
	standalone: false,
	templateUrl: './contact.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './contact.component.scss'
})
export class ContactComponent extends ContenidoBaseComponent implements OnInit {
	email: { titulo: string; texto: string } | null = null;
	tlf: { titulo: string; texto: string } | null = null;
	itemIntro: { titulo: string; texto: string } | null = null;

	// Plain values read from the editable texts (they are stored as HTML links)
	correo = '';
	telefono = '';
	telefonoEnlace = '';
	// Digits only, for wa.me; empty hides the WhatsApp entry
	whatsapp = '';

	tokenCaptcha = '';
	enviando = false;
	faltan: string[] = [];

	form = this.formularioVacio();

	constructor(
		contenido: ContenidoService,
		contenidoWeb: ContenidoWebService,
		imagenes: ImagenesService,
		translate: TranslateService,
		private contactService: ContactService,
		private snackBar: MatSnackBar,
		private configuracion: ConfiguracionService,
		public layout: LayoutComponent,
		public idioma: IdiomaService
	) {
		super(contenido, contenidoWeb, imagenes, translate, 'contact');
	}

	/** First photo uploaded for the contact page, as a resized copy. */
	get foto(): { src: string; srcset: string | null; alt: string } {
		const img = this.images[0];
		return img ? { src: ImagenesService.variante(img.url.replace(/^\/uploads\//, ''), 800), srcset: img.srcset, alt: img.alt } : FOTO_POR_DEFECTO;
	}

	override async ngOnInit(): Promise<void> {
		await super.ngOnInit();
		this.form.prefijo = prefijoPorIdioma(this.translate.currentLang());

		this.configuracion.getValor('whatsapp').subscribe({
			next: cfg => { this.whatsapp = (cfg?.valor || '').replace(/\D/g, ''); },
			error: () => { this.whatsapp = ''; }
		});

		this.layout.captchaResuelto$.subscribe(token => {
			this.tokenCaptcha = token;
			this.enviarMensaje();
		});
	}

	protected actualizarContenido(): void {
		this.itemIntro = this.getContenido(26);
		this.email = this.getContenido(7);
		this.tlf = this.getContenido(8);
		const texto = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
		this.correo = texto(this.email.texto);
		this.telefono = texto(this.tlf.texto);
		this.telefonoEnlace = this.telefono.replace(/[^\d+]/g, '');
	}

	/** Checks the form; if something is missing it is listed above the button, otherwise the
	 *  reCAPTCHA runs and its answer sends the message. */
	enviar(formulario: NgForm): void {
		const t = (clave: string) => this.translate.instant(clave);
		this.faltan = [];
		if (!this.form.nombre.trim()) this.faltan.push(t('CONTACT.MISSING-NAME'));
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.form.email.trim())) this.faltan.push(t('CONTACT.MISSING-EMAIL'));
		if (!this.form.mensaje.trim()) this.faltan.push(t('CONTACT.MISSING-MESSAGE'));
		if (this.faltan.length) {
			formulario.control.markAllAsTouched();
			return;
		}
		this.enviando = true;
		this.layout.captchaRef?.execute();
	}

	enviarMensaje(): void {
		if (!this.tokenCaptcha) return;

		const data = {
			nombre: this.form.nombre,
			email: this.form.email,
			telefono: this.form.telefono ? `${this.form.prefijo} ${this.form.telefono}` : '',
			fechas: this.form.fechas,
			mensaje: this.form.mensaje,
			recaptcha: this.tokenCaptcha,
			// The acknowledgement email goes out in the language the visitor is browsing in
			idioma: this.translate.currentLang()
		};

		this.contactService.enviarMensaje(data).subscribe({
			next: () => {
				this.snackBar.open(this.translate.instant('SNACKBAR.MESSAGE-SENT'), undefined, {
					duration: 3000,
					panelClass: ['snackbar-success']
				});
				this.form = this.formularioVacio();
				this.terminar();
			},
			error: () => {
				this.snackBar.open(this.translate.instant('SNACKBAR.MESSAGE-SENT-ERROR'), undefined, {
					duration: 3000,
					panelClass: ['snackbar-error']
				});
				this.terminar();
			}
		});
	}

	private terminar(): void {
		this.enviando = false;
		this.tokenCaptcha = '';
		this.layout.resetCaptcha();
	}

	private formularioVacio() {
		return { nombre: '', email: '', prefijo: prefijoPorIdioma(this.translate?.currentLang?.() || 'es'), telefono: '', fechas: '', mensaje: '' };
	}
}
