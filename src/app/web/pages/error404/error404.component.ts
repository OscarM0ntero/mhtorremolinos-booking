import { Component, ChangeDetectionStrategy, RESPONSE_INIT, inject } from '@angular/core';
import { IdiomaService } from '../../../services/idioma.service';

@Component({
	selector: 'app-error404',
	standalone: false,
	templateUrl: './error404.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: './error404.component.scss'
})
export class Error404Component {
	readonly idioma = inject(IdiomaService);

	constructor() {
		// Unknown addresses used to answer 200 with this page, which Google files as a "soft
		// 404". On the server the response now carries a real 404 (null in the browser).
		const respuesta = inject(RESPONSE_INIT, { optional: true });
		if (respuesta) respuesta.status = 404;
	}
}
