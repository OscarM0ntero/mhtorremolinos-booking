import { NgModule } from '@angular/core';
import { CommonModule, registerLocaleData } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MAT_DATE_LOCALE } from '@angular/material/core';
import { TranslatePipe, provideTranslateService } from '@ngx-translate/core';
import { RecaptchaModule } from 'ng-recaptcha-2';
import localeEs from '@angular/common/locales/es';

import { MaterialModule } from '../material/material.module';
import { PrimeNgModule } from '../common/primeng.module';
import { WebRoutingModule } from './web-routing.module';
import { provideCargadorTraducciones } from '../translate-loader';

// Public pages
import { HomeComponent } from './pages/home/home.component';
import { LayoutComponent } from './pages/layout/layout.component';
import { GalleryComponent } from './pages/gallery/gallery.component';
import { LocationComponent } from './pages/location/location.component';
import { BookingComponent } from './pages/booking/booking.component';
import { ContactComponent } from './pages/contact/contact.component';
import { LoginComponent } from './pages/login/login.component';
import { Error404Component } from './pages/error404/error404.component';
import { ApartmentComponent } from './pages/apartment/apartment.component';
import { LegalComponent } from './pages/legal/legal.component';
import { GridOverlayComponent } from './pages/home/components/grid-overlay/grid-overlay.component';
import { SeoService } from '../services/seo.service';
import { IdiomaService } from '../services/idioma.service';
import { ResenasCarruselComponent } from './pages/home/components/resenas-carrusel/resenas-carrusel.component';
import { PreguntasFrecuentesComponent } from './components/preguntas-frecuentes/preguntas-frecuentes.component';
import { DisponibilidadComponent } from './pages/booking/components/disponibilidad/disponibilidad.component';
import { RecoverPasswordComponent } from './pages/login/recover-password/recover-password.component';
import { LoginMenuComponent } from './pages/login/login-menu/login-menu.component';
import { ReservaTokenComponent } from './pages/reserva-token/reserva-token.component';
import { OfertaComponent } from './pages/oferta/oferta.component';
import { CookieBannerComponent } from './pages/layout/components/cookie-banner/cookie-banner.component';
import { SelectorPaisComponent } from './components/selector-pais/selector-pais.component';
import { SliderFotosComponent } from './components/slider-fotos/slider-fotos.component';

registerLocaleData(localeEs);

@NgModule({
    declarations: [
        HomeComponent,
        LayoutComponent,
        GalleryComponent,
        LocationComponent,
        BookingComponent,
        ContactComponent,
        LoginComponent,
        Error404Component,
        ApartmentComponent,
        LegalComponent,
        GridOverlayComponent,
        ResenasCarruselComponent,
        PreguntasFrecuentesComponent,
        DisponibilidadComponent,
        RecoverPasswordComponent,
        LoginMenuComponent,
        ReservaTokenComponent,
        OfertaComponent,
        CookieBannerComponent,
        SelectorPaisComponent,
        SliderFotosComponent,
        // AdminModule and ClientModule are lazy-loaded → not declared here
    ],
    imports: [
        CommonModule,
        WebRoutingModule,
        MaterialModule,
        MatTooltipModule,
        MatSlideToggleModule,
        FormsModule,
        // HttpClientModule is removed on purpose: it provided HttpClient again in
        // this module's injector and overrode the root provideHttpClient().
        PrimeNgModule,
        MatDialogModule,
        RecaptchaModule,
        // In @ngx-translate 18 there is no TranslateModule any more: the pipe is standalone and
        // imported, and the service is registered below in providers. This module is lazy and
        // used to call forRoot(), which in a child module created its own instance of
        // TranslateService; provideTranslateService() here keeps that same separation.
        TranslatePipe,
        // CalendarModule removed from the main bundle → it lives in AdminModule (lazy)
    ],
    providers: [
        // WATCH OUT: provideTranslateService() without a loader registers a
        // TranslateNoOpLoader in THIS injector, which hides the root loader. This
        // module's service was then left without translations and the SSR rendered
        // the raw keys (NAVBAR.HOME...). That is why the loader is declared again
        // right after it: coming later in the array, it wins over the no-op.
        provideTranslateService({ lang: 'es', fallbackLang: 'es' }),
        ...provideCargadorTraducciones(),
        { provide: MAT_DATE_LOCALE, useValue: 'es-ES' },
        SeoService,
        IdiomaService,
    ]
})
export class WebModule { }
