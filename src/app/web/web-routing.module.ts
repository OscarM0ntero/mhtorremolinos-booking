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
import { OfertaComponent } from './pages/oferta/oferta.component';

import { PublicGuard } from '../guards/public.guard';
import { AdminGuard } from '../guards/admin.guard';

const routes: Routes = [
    {
        path: '',
        component: LayoutComponent,
        canActivate: [PublicGuard],
        children: [
            { path: '', component: HomeComponent, data: { seo: 'HOME' }, canActivate: [PublicGuard] },
            { path: 'apartment', component: ApartmentComponent, data: { seo: 'APARTMENT' }, canActivate: [PublicGuard] },
            { path: 'gallery', component: GalleryComponent, data: { seo: 'GALLERY' }, canActivate: [PublicGuard] },
            { path: 'location', component: LocationComponent, data: { seo: 'LOCATION' }, canActivate: [PublicGuard] },
            { path: 'contact', component: ContactComponent, data: { seo: 'CONTACT' }, canActivate: [PublicGuard] },
            { path: 'book', component: BookingComponent, data: { seo: 'BOOKING' }, canActivate: [PublicGuard] },
            { path: 'legal', component: LegalComponent, data: { seo: 'LEGAL' }, canActivate: [PublicGuard] },
            { path: 'faq', component: PreguntasFrecuentesComponent, data: { seo: 'FAQ' }, canActivate: [PublicGuard] },
            { path: 'booking/:token', component: ReservaTokenComponent, data: { seo: 'PRIVADA' }, canActivate: [PublicGuard] },
            { path: 'offer/:token', component: OfertaComponent, data: { seo: 'PRIVADA' }, canActivate: [PublicGuard] },
            {
                path: 'login',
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
            // Addresses in Spanish until December 2026. The server answers them with a 301; these cover a
            // link to an old address followed inside the app
            { path: 'apartamento', redirectTo: 'apartment', pathMatch: 'full' },
            { path: 'galeria', redirectTo: 'gallery', pathMatch: 'full' },
            { path: 'localizacion', redirectTo: 'location', pathMatch: 'full' },
            { path: 'contacto', redirectTo: 'contact', pathMatch: 'full' },
            { path: 'reservar', redirectTo: 'book', pathMatch: 'full' },
            { path: 'preguntas-frecuentes', redirectTo: 'faq', pathMatch: 'full' },
            { path: 'reserva/:token', redirectTo: 'booking/:token', pathMatch: 'full' },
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
