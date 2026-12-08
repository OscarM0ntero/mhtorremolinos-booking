// Requires a valid token AND the administrator role.
// Use it on any endpoint that changes the site or exposes customer data.
import { Request, Response, NextFunction } from 'express';
import { verificarToken } from './verificarToken.js';

export function verificarAdmin(req: Request, res: Response, next: NextFunction) {
    verificarToken(req, res, () => {
        const usuario = (req as any).usuario;
        if (usuario?.rol !== 'administrador') {
            return res.status(403).json({ error: 'Acceso denegado' });
        }
        return next();
    });
}
