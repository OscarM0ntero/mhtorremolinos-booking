import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialogConfig, MatDialogModule } from '@angular/material/dialog';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { MAT_TOOLTIP_DEFAULT_OPTIONS, MatTooltipDefaultOptions, MatTooltipModule } from '@angular/material/tooltip';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslatePipe } from '@ngx-translate/core';
import { CalendarModule, DateAdapter } from 'angular-calendar';
import { adapterFactory } from 'angular-calendar/date-adapters/date-fns';

import { MaterialModule } from '../../../material/material.module';
import { AccountModule } from '../../shared/account.module';
import { AdminRoutingModule } from './admin-routing.module';
import { EditBookingDialogComponent } from './components/admin-booking-manager/dialogs/edit-booking-dialog.component';

import { AdminComponent } from './admin.component';
import { AdminPanelLayoutComponent } from './components/admin-panel-layout/admin-panel-layout.component';
import { AdminCalendarManagerComponent } from './components/admin-calendar-manager/admin-calendar-manager.component';
import { AdminBookingManagerComponent } from './components/admin-booking-manager/admin-booking-manager.component';
import { AdminUsersManagerComponent } from './components/admin-users-manager/admin-users-manager.component';
import { AdminConfigManagerComponent } from './components/admin-config-manager/admin-config-manager.component';
import { AdminResenasManagerComponent } from './components/admin-resenas-manager/admin-resenas-manager.component';
import { AdminCodigosManagerComponent } from './components/admin-codigos-manager/admin-codigos-manager.component';
import { AdminOfertasManagerComponent } from './components/admin-ofertas-manager/admin-ofertas-manager.component';
import { AdminContentManagerComponent } from './components/admin-content-manager/admin-content-manager.component';
import { ContentEditorComponent } from './components/content-editor/content-editor.component';
import { AdminImagesManagerComponent } from './components/admin-images-manager/admin-images-manager.component';
import { ImagesListComponent } from './components/images-list/images-list.component';
import { UploadImageComponent } from './components/upload-image/upload-image.component';
import { EditUserDialogComponent } from './components/admin-users-manager/dialogs/edit-user-dialog/edit-user-dialog.component';
import { AddUserDialogComponent } from './components/admin-users-manager/dialogs/add-user-dialog/add-user-dialog.component';

@NgModule({
    declarations: [
        AdminComponent,
        AdminPanelLayoutComponent,
        AdminCalendarManagerComponent,
        AdminBookingManagerComponent,
        AdminUsersManagerComponent,
        AdminConfigManagerComponent,
        AdminResenasManagerComponent,
        AdminCodigosManagerComponent,
        AdminOfertasManagerComponent,
        AdminContentManagerComponent,
        ContentEditorComponent,
        AdminImagesManagerComponent,
        ImagesListComponent,
        UploadImageComponent,
        EditUserDialogComponent,
        AddUserDialogComponent,
        EditBookingDialogComponent,
    ],
    imports: [
        CommonModule,
        FormsModule,
        MaterialModule,
        MatTooltipModule,
        MatSlideToggleModule,
        MatDialogModule,
        TranslatePipe,
        AccountModule,
        AdminRoutingModule,
        CalendarModule.forRoot({
            provide: DateAdapter,
            useFactory: adapterFactory,
        }),
    ],
    providers: [
        // The panel uses the same light fields as the booking and contact forms (.form-claro in
        // styles.scss): filled boxes with the label inside, instead of outlined ones whose label
        // cut the border. Dialogs open outside the layout, so they get the class themselves.
        { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'fill' } },
        { provide: MAT_DIALOG_DEFAULT_OPTIONS, useValue: { ...new MatDialogConfig(), panelClass: 'form-claro' } },
        // Tooltips only with a mouse. On a touch screen they get in the way of their button: iOS can
        // spend the tap on showing the tooltip, so the button does nothing, and a scroll that starts
        // on the button does not move the page.
        {
            provide: MAT_TOOLTIP_DEFAULT_OPTIONS,
            useValue: {
                showDelay: 0,
                hideDelay: 0,
                touchendHideDelay: 0,
                touchGestures: 'off',
                detectHoverCapability: () => typeof window !== 'undefined'
                    && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches,
            } satisfies MatTooltipDefaultOptions,
        },
    ],
})
export class AdminModule { }
