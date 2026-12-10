import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'path';

const execFileAsync = promisify(execFile);

// ImageMagick's command: 'convert' (ImageMagick 6, the server's) unless IMAGEMAGICK_BIN says
// otherwise, e.g. 'magick' for ImageMagick 7 on a development machine, where 'convert' may
// even be an unrelated Windows tool.
export function binarioImageMagick(): string {
    return process.env['IMAGEMAGICK_BIN'] || 'convert';
}

export async function generarThumbnail(nombreArchivo: string): Promise<string> {
    const inputPath = path.resolve('uploads', nombreArchivo);
    const nombreThumbnail = nombreArchivo.replace(/(\.[^.]+)$/, 't.webp');
    const outputPath = path.resolve('uploads', nombreThumbnail);

    // execFile passes the arguments straight to ImageMagick, without a shell. Through a shell,
    // the '>' of the geometry ("only shrink larger images") was read as a redirection, and a
    // file name could have injected commands.
    await execFileAsync(binarioImageMagick(), [inputPath, '-resize', '800x800>', '-quality', '75', outputPath]);

    return nombreThumbnail;
}
