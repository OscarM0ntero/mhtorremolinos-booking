import { Injectable, inject } from '@angular/core';
import {
	HttpInterceptor,
	HttpRequest,
	HttpHandler,
	HttpEvent
} from '@angular/common/http';
import { Observable } from 'rxjs';
import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID } from '@angular/core';

@Injectable()
export class TokenInterceptor implements HttpInterceptor {
	private platformId = inject(PLATFORM_ID);

	intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
		// Only use the token in the browser
		if (!isPlatformBrowser(this.platformId)) return next.handle(req);

		const token = localStorage.getItem('token');

		// Only inject it when there is a token and the request goes to /api/
		if (token && req.url.startsWith('/api/')) {
			const cloned = req.clone({
				setHeaders: {
					Authorization: `Bearer ${token}`
				}
			});
			return next.handle(cloned);
		}

		return next.handle(req);
	}
}
