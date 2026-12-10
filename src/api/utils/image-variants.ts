// Resized WebP copies of the uploaded photos, made on first request and kept on disk.
//
// The originals in /uploads are straight from a phone camera (4–8 MB each) and the pages
// used to show them as they were. Each page now asks for the width it needs through
// /uploads/w/<width>/<file> (with srcset, so the browser picks), and the server answers
// with a WebP of that width, generated once with ImageMagick and then served from disk.
// Doing it on demand covers the photos already uploaded without running any script on
// the server, and new uploads need no extra step either.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { binarioImageMagick } from './image-tools.js';

const execFileAsync = promisify(execFile);

// Only these widths exist: anything else is a 404, so nobody can fill the disk by asking
// for every width from 1 to 10000
export const ANCHOS_VARIANTE = [400, 800, 1200, 1600, 2400];

const carpetaUploads = path.resolve('uploads');
export const carpetaVariantes = path.join(carpetaUploads, 'variantes');

// ImageMagick is heavy on a small server: at most two conversions at a time, and a
// conversion already running for the same file is shared, not repeated
const MAX_SIMULTANEAS = 2;
let activas = 0;
const esperando: Array<() => void> = [];
const enCurso = new Map<string, Promise<void>>();

async function conTurno<T>(tarea: () => Promise<T>): Promise<T> {
    if (activas >= MAX_SIMULTANEAS) {
        await new Promise<void>(resolver => esperando.push(resolver));
    }
    activas++;
    try {
        return await tarea();
    } finally {
        activas--;
        esperando.shift()?.();
    }
}

// The original's extension is kept in the name (photo.jpg -> photo.jpg.webp), so photo.jpg and
// photo.png never share a copy
function rutaVariante(archivo: string, ancho: number): string {
    return path.join(carpetaVariantes, String(ancho), `${archivo}.webp`);
}

// A plain file name directly inside /uploads: no folders, no "..", not hidden
function nombreValido(archivo: string): boolean {
    return !!archivo
        && archivo === path.basename(archivo)
        && !archivo.startsWith('.')
        && !archivo.includes('\0')
        && /\.(jpe?g|png|webp)$/i.test(archivo);
}

/**
 * Path of the WebP copy of `archivo` at `ancho` pixels wide, generating it if needed.
 * Returns null when the width is not allowed or the original does not exist.
 * Throws if ImageMagick fails, so the caller can fall back to the original.
 */
export async function obtenerVariante(archivo: string, ancho: number): Promise<string | null> {
    if (!ANCHOS_VARIANTE.includes(ancho) || !nombreValido(archivo)) return null;

    const origen = path.join(carpetaUploads, archivo);
    const statOrigen = await fs.stat(origen).catch(() => null);
    if (!statOrigen?.isFile()) return null;

    const destino = rutaVariante(archivo, ancho);
    const statDestino = await fs.stat(destino).catch(() => null);
    // Regenerated if the original was replaced after the copy was made
    if (statDestino && statDestino.mtimeMs >= statOrigen.mtimeMs) return destino;

    let tarea = enCurso.get(destino);
    if (!tarea) {
        tarea = conTurno(async () => {
            await fs.mkdir(path.dirname(destino), { recursive: true });
            // Written to a temporary name and renamed, so a half-written file is never served
            const temporal = `${destino}.${process.pid}.${Date.now()}.tmp`;
            try {
                // -auto-orient: phone photos rely on an EXIF flag for their rotation.
                // -strip: drops the EXIF data, GPS position included.
                // 'x>' only shrinks: a photo narrower than the width is kept as it is.
                await execFileAsync(binarioImageMagick(), [
                    origen, '-auto-orient', '-resize', `${ancho}x>`, '-strip',
                    '-quality', '74', `webp:${temporal}`,
                ]);
                await fs.rename(temporal, destino);
            } catch (error) {
                await fs.unlink(temporal).catch(() => { });
                throw error;
            }
        }).finally(() => enCurso.delete(destino));
        enCurso.set(destino, tarea);
    }
    await tarea;
    return destino;
}

// Removes every resized copy of a photo (when the admin deletes it)
export async function borrarVariantes(archivo: string): Promise<void> {
    if (!nombreValido(archivo)) return;
    await Promise.all(ANCHOS_VARIANTE.map(ancho => fs.unlink(rutaVariante(archivo, ancho)).catch(() => { })));
}
