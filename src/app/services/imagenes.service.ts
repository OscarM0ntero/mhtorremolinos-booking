import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of } from 'rxjs';
import { switchMap, map, catchError } from 'rxjs/operators';
import { DeleteImgConfirmDialogComponent } from '../web/pages/admin/components/dialogs/delete-img-confirm-dialog.component';

@Injectable({
	providedIn: 'root'
})
export class ImagenesService {

	constructor(private http: HttpClient, private dialog: MatDialog) { }

	loadImages(pagina: string): Observable<any[]> {
		return this.http.get<any[]>('/api/imagenes?pagina=' + pagina).pipe(
			map(res =>
				res.map(img => ({
					id: img.id,
					url: `/uploads/${img.url}`,
					url_thumbnail: `/uploads/${img.url_thumbnail || img.url}`,
					// Resized WebP copies made by the server (/uploads/w/<width>/<file>). The pages
					// use src + srcset + sizes so the browser downloads only the width it needs,
					// instead of the 4-8 MB original.
					src: ImagenesService.variante(img.url, 1200),
					srcset: ImagenesService.srcset(img.url),
					alt: img.alt,
					orden: img.orden
				}))
			)
		);
	}

	// Widths the server generates (ANCHOS_VARIANTE in src/api/utils/image-variants.ts)
	static readonly ANCHOS = [400, 800, 1200, 1600, 2400];

	static variante(archivo: string, ancho: number): string {
		return `/uploads/w/${ancho}/${encodeURIComponent(archivo)}`;
	}

	static srcset(archivo: string, anchos: number[] = ImagenesService.ANCHOS): string {
		return anchos.map(a => `${ImagenesService.variante(archivo, a)} ${a}w`).join(', ');
	}

	deleteImage(id: number): Observable<boolean> {
		const dialogRef = this.dialog.open(DeleteImgConfirmDialogComponent);

		return dialogRef.afterClosed().pipe(
			switchMap(result => {
				if (result) {
					return this.http.delete(`/api/imagenes/${id}`).pipe(
						map(() => true),
						catchError(() => of(false))
					);
				} else {
					return of(false);
				}
			})
		);
	}

}
