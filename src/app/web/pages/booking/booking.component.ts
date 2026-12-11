import { Component, ChangeDetectionStrategy } from '@angular/core';
import { IdiomaService } from '../../../services/idioma.service';

@Component({
	selector: 'app-booking',
	standalone: false,
	templateUrl: './booking.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './booking.component.scss'
})
export class BookingComponent {
	constructor(public idioma: IdiomaService) { }
}
