import { Component, Input, ChangeDetectionStrategy } from '@angular/core';

@Component({
	selector: 'app-grid-overlay',
	standalone: false,
	templateUrl: './grid-overlay.component.html',
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrls: ['./grid-overlay.component.scss']
})
export class GridOverlayComponent {
	@Input() contenido?: { titulo: string; texto: string };
	@Input() imagen?: string;
	@Input() srcset?: string;
	@Input() alt = '';

	columns = 26;
	rows = 24;
	totalCells = this.columns * this.rows;

	cells = Array.from({ length: this.totalCells });

}
