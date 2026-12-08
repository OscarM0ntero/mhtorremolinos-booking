/**
 * Bridge between the Express app in src/server.ts and the application's TranslateLoader.
 *
 * During SSR the translations are read from disk (in production they sit next to the bundle, in
 * dist/mhtorremolinos-booking/browser/assets/i18n/) instead of being fetched over the network. The server
 * knows where that folder is, and translate-loader.ts needs the content, but it is also
 * compiled for the browser and therefore cannot import anything from Node. So the server
 * leaves a reader function here at startup and the loader picks it up.
 *
 * The hand-over goes through globalThis on purpose: server.ts and the application are two different
 * entry points of the same build and nothing guarantees they share the instance of this module.
 */
export type LectorTraducciones = (idioma: string) => Record<string, unknown> | null;

const CLAVE_GLOBAL = '__mhTorremolinosLectorTraducciones__';

type Registro = Record<string, LectorTraducciones | undefined>;

export function registrarLectorTraducciones(lector: LectorTraducciones): void {
	(globalThis as unknown as Registro)[CLAVE_GLOBAL] = lector;
}

export function obtenerLectorTraducciones(): LectorTraducciones | null {
	return (globalThis as unknown as Registro)[CLAVE_GLOBAL] ?? null;
}
