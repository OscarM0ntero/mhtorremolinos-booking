import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { MaterialModule } from '../../material/material.module';
import { AccountComponent } from './account/account.component';

/**
 * Shared module that declares AccountComponent,
 * used in both /admin/cuenta and /cliente/cuenta.
 */
@NgModule({
    declarations: [AccountComponent],
    imports: [
        CommonModule,
        FormsModule,
        MaterialModule,
        TranslatePipe,
    ],
    exports: [AccountComponent],
})
export class AccountModule { }
