import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'path';

const execFileAsync = promisify(execFile);

export async function generarThumbnail(nombreArchivo: string): Promise<string> {
    const inputPath = path.resolve('uploads', nombreArchivo);
    const nombreThumbnail = nombreArchivo.replace(/(\.[^.]+)$/, 't.webp');
    const outputPath = path.resolve('uploads', nombreThumbnail);

    // execFile passes the arguments straight to ImageMagick, without a shell. Through a shell,
    // the '>' of the geometry ("only shrink larger images") was read as a redirection, and a
    // file name could have injected commands.
    await execFileAsync('convert', [inputPath, '-resize', '800x800>', '-quality', '75', outputPath]);

    return nombreThumbnail;
}
