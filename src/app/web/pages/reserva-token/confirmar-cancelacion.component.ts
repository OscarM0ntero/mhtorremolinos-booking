// Confirmation dialog before cancelling a booking from the magic link.
// The amounts are shown as a breakdown (paid → fees → refund) instead of
// scattered across different sentences: it is the last moment to understand how much comes back.
import { Component, Inject, ChangeDetectionStrategy } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MaterialModule } from '../../../material/material.module';
import { TranslatePipe } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';

@Component({
	selector: 'app-confirmar-cancelacion',
	template: `
      <div class="cc-dialogo">
        <h2 class="cc-titulo">{{ 'MANAGE.CANCEL-CONFIRM-TITLE' | translate }}</h2>
      
        <div class="cc-desglose">
          <!-- With no fees to withhold the three rows are redundant: the refund alone is enough -->
          @if (data.comision > 0) {
            <div class="cc-fila">
              <span>{{ 'MANAGE.AMOUNT-PAID' | translate }}</span>
              <span>{{ data.pagado | currency:'EUR':'symbol':'1.2-2':'es-ES' }}</span>
            </div>
          }
          @if (data.comision > 0) {
            <div class="cc-fila cc-fila--gastos">
              <span>{{ 'MANAGE.FEE-LINE' | translate: { pct: data.pct } }}</span>
              <span>−{{ data.comision | currency:'EUR':'symbol':'1.2-2':'es-ES' }}</span>
            </div>
          }
          <div class="cc-fila cc-fila--total">
            <span>{{ 'MANAGE.WILL-REFUND' | translate }}</span>
            <strong>{{ data.importe | currency:'EUR':'symbol':'1.2-2':'es-ES' }}</strong>
          </div>
        </div>
      
        <p class="cc-nota">
          {{ 'MANAGE.CANCEL-CONFIRM-TEXT' | translate }}
          <strong class="cc-nota-aviso">{{ 'MANAGE.CANCEL-UNDO-WARNING' | translate }}</strong>
        </p>
      
        <mat-dialog-actions class="cc-acciones">
          <button mat-stroked-button [mat-dialog-close]="false">{{ 'MANAGE.CANCEL-NO' | translate }}</button>
          <button mat-raised-button class="btn-peligro" [mat-dialog-close]="true">{{ 'MANAGE.CANCEL-YES' | translate }}</button>
        </mat-dialog-actions>
      </div>
      `,
	styles: [`
    .cc-dialogo {
      padding: 26px 26px 14px;
      max-width: 420px;
    }

    .cc-titulo {
      margin: 0 0 18px;
      font-size: 21px;
      text-align: center;
      color: var(--color-primary);
    }

    /* Framing the breakdown makes it clear that the three figures are one calculation */
    .cc-desglose {
      background: #faf9f5;
      border: 1px solid #e2ded4;
      border-radius: 8px;
      padding: 12px 14px;
    }

    .cc-fila {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 16px;
      font-size: 14px;
      color: #555;
      padding: 3px 0;
    }

    .cc-fila span:last-child {
      white-space: nowrap;
    }

    .cc-fila--gastos {
      color: #6b4200;
    }

    .cc-fila--total {
      border-top: 1px solid #e2ded4;
      margin-top: 8px;
      padding-top: 10px;
      font-size: 15px;
      color: var(--color-primary);
    }

    .cc-fila--total strong {
      font-size: 18px;
      white-space: nowrap;
    }

    .cc-nota {
      margin: 14px 0 0;
      font-size: 12.5px;
      line-height: 1.5;
      color: #888;
      text-align: center;
    }

    /* Slightly darker than the rest of the note: in bold on light grey it barely stood out */
    .cc-nota-aviso {
      color: #555;
      font-weight: 700;
    }

    /* Kept apart: they are opposite actions and one of them cannot be undone */
    .cc-acciones {
      display: flex;
      justify-content: center;
      gap: 14px;
      padding: 20px 0 0;
    }

    /* Material gives different margins to raised and stroked buttons, and stacked they did not line up */
    .cc-acciones button {
      min-width: 132px;
      margin: 0;
    }

    @media (max-width: 480px) {
      .cc-dialogo { padding: 22px 18px 12px; }
      .cc-acciones { flex-direction: column-reverse; gap: 10px; }
      .cc-acciones button { width: 100%; }
    }
  `],
	changeDetection: ChangeDetectionStrategy.Eager,
	imports: [MaterialModule, TranslatePipe, CommonModule]
})
export class ConfirmarCancelacionComponent {
	constructor(@Inject(MAT_DIALOG_DATA) public data: {
		importe: number;   // amount refunded
		pagado: number;    // amount charged
		comision: number;  // cancellation fees withheld
		pct: number;
	}) { }
}
