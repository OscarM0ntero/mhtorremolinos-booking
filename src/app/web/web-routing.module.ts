import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { LayoutComponent } from './pages/layout/layout.component';
import { HomeComponent } from './pages/home/home.component';
import { GalleryComponent } from './pages/gallery/gallery.component';
import { BookingComponent } from './pages/booking/booking.component';
import { ContactComponent } from './pages/contact/contact.component';
import { LocationComponent } from './pages/location/location.component';
import { LoginComponent } from './pages/login/login.component';
import { Error404Component } from './pages/error404/error404.component';
import { ApartmentComponent } from './pages/apartment/apartment.component';
import { LegalComponent } from './pages/legal/legal.component';
import { PreguntasFrecuentesComponent } from './components/preguntas-frecuentes/preguntas-frecuentes.component';
import { RecoverPasswordComponent } from './pages/login/recover-password/recover-password.component';
import { LoginMenuComponent } from './pages/login/login-menu/login-menu.component';
import { ReservaTokenComponent } from './pages/reserva-token/reserva-token.component';

import { PublicGuard } from '../guards/public.guard';
import { AdminGuard } from '../guards/admin.guard';

const routes: Routes = [
    {
        path: '',
        component: LayoutComponent,
        canActivate: [PublicGuard],
        children: [
            { path: '', component: HomeComponent, data: { seo: 'HOME' }, canActivate: [PublicGuard] },
            { path: 'apartamento', component: ApartmentComponent, data: { seo: 'APARTMENT' }, canActivate: [PublicGuard] },
            { path: 'galeria', component: GalleryComponent, data: { seo: 'GALLERY' }, canActivate: [PublicGuard] },
            { path: 'localizacion', component: LocationComponent, data: { seo: 'LOCATION' }, canActivate: [PublicGuard] },
            { path: 'contacto', component: ContactComponent, data: { seo: 'CONTACT' }, canActivate: [PublicGuard] },
            { path: 'reservar', component: BookingComponent, data: { seo: 'BOOKING' }, canActivate: [PublicGuard] },
            { path: 'legal', component: LegalComponent, data: { seo: 'LEGAL' }, canActivate: [PublicGuard] },
            { path: 'preguntas-frecuentes', component: PreguntasFrecuentesComponent, data: { seo: 'FAQ' }, canActivate: [PublicGuard] },
            { path: 'reserva/:token', component: ReservaTokenComponent, data: { seo: 'PRIVADA' }, canActivate: [PublicGuard] },
            {
                path: 'iniciar-sesion',
                component: LoginComponent,
                data: { seo: 'PRIVADA' },
                canActivate: [PublicGuard],
                children: [
                    { path: '', component: LoginMenuComponent },
                    { path: 'recover', component: RecoverPasswordComponent },
                ]
            },
            {
                path: 'admin',
                canActivate: [AdminGuard],
                data: { seo: 'PRIVADA' },
                loadChildren: () => import('./pages/admin/admin.module').then(m => m.AdminModule),
            },
            { path: '**', component: Error404Component, data: { seo: 'NOT_FOUND' } }
        ]
    }
];

@NgModule({
    imports: [
        RouterModule.forChild(routes)
    ],
    exports: [RouterModule],
})
export class WebRoutingModule { }
