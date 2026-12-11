// Guard for users logged in as admin
import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';

export const AdminGuard: CanActivateFn = () => {
	const auth = inject(AuthService);
	const router = inject(Router);

	if (!auth.isLoggedIn()) {
		auth.logout();
		router.navigate(['/login']);
		return false;
	}

	if (auth.getRol() !== 'administrador') {
		router.navigate(['/login']);
		return false;
	}

	return true;
};
