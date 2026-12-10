// Dialog shown when returning from Stripe with the payment completed.
// The link to the booking only appears if the token is still in sessionStorage (the same tab that
// made the payment). If it is not, the confirmation email carries that same link anyway.
import { Component, Inject, ChangeDetectionStrategy } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { RouterModule } from '@angular/router';

import { MaterialModule } from '../../../../../../material/material.module';
import { TranslatePipe } from '@ngx-translate/core';
import { IdiomaService } from '../../../../../../services/idioma.service';

@Component({
	selector: 'app-pago-completado',
	template: `
      <div class="pc-dialogo">
        <div class="pc-tic">✓</div>
        <h2 class="pc-titulo">{{ 'BOOKING.PAYMENT-OK-TITLE' | translate }}</h2>
        <p class="pc-texto">{{ 'BOOKING.PAYMENT-OK-TEXT' | translate }}</p>
        <mat-dialog-actions class="pc-acciones">
          @if (data?.token) {
            <a mat-raised-button class="pc-principal"
              [routerLink]="idioma.ruta('/reserva/' + data.token)" mat-dialog-close>
              {{ 'BOOKING.VIEW-BOOKING' | translate }}
            </a>
          }
          <button mat-stroked-button mat-dialog-close>{{ 'BOOKING.CLOSE' | translate }}</button>
        </mat-dialog-actions>
      </div>
      `,
	styles: [`
    /* The width is set by dialog.open({ width }): it cannot be done from here, because the
       component host has no width of its own. With the natural width the two buttons added up to more
       than the container and wrapped onto two lines, and in German the text is even longer. */
    :host {
      display: block;
    }

    .pc-dialogo {
      padding: 30px 26px 14px;
      text-align: center;
      box-sizing: border-box;
    }

    .pc-tic {
      font-size: 42px;
      line-height: 1;
      color: var(--color-primary);
    }

    .pc-titulo {
      margin: 10px 0 8px;
      font-size: 21px;
      color: var(--color-primary);
    }

    .pc-texto {
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
      color: #555;
    }

    .pc-acciones {
      display: flex;
      justify-content: center;
      gap: 12px;
      padding: 22px 0 0;
    }

    .pc-acciones button,
    .pc-acciones a {
      margin: 0;
      min-width: 130px;
    }

    .pc-principal {
      background: var(--color-primary);
      color: #fff;
    }

    @media (max-width: 480px) {
      .pc-dialogo { padding: 26px 18px 12px; }
      .pc-acciones { flex-direction: column; gap: 10px; }
      .pc-acciones button,
      .pc-acciones a { width: 100%; }
    }
  `],
	changeDetection: ChangeDetectionStrategy.Eager,
	imports: [MaterialModule, TranslatePipe, RouterModule]
})
export class PagoCompletadoComponent {
	constructor(
		@Inject(MAT_DIALOG_DATA) public data: { token: string | null },
		public idioma: IdiomaService
	) { }
}
