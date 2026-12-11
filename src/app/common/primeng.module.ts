// PrimeNG component library
import { NgModule } from '@angular/core';

import { GalleriaModule } from 'primeng/galleria';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { CardModule } from 'primeng/card';
import { MenubarModule } from 'primeng/menubar';

@NgModule({
	exports: [
		GalleriaModule,
		ButtonModule,
		DialogModule,
		InputTextModule,
		CardModule,
		MenubarModule
	]
})
export class PrimeNgModule { }
