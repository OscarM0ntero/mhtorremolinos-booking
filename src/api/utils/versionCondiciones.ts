import crypto from 'node:crypto';

/**
 * The booking terms a guest accepts, stored word for word (migration 022).
 *
 * The terms are sections of the legal page kept in `contenido`, editable from the panel. When a
 * booking is made, the wording shown to the guest (in their language) is stored once in
 * condiciones_versiones, identified by its SHA-256, and the booking points to that version. So an
 * edit made later never changes what a past booking shows as accepted.
 */

// "4. Condiciones de reserva" and "6. Ley aplicable y jurisdicción"
export const SECCIONES_CONDICIONES = [23, 25];

type Consulta = { query: (sql: string, valores?: any[]) => Promise<any> };

/** Stores the current wording in `idioma` if it is new, and returns its id (null if there is none). */
export async function versionCondiciones(db: Consulta, idioma: string): Promise<number | null> {
    const columna = ['es', 'en', 'de', 'no'].includes(idioma) ? idioma : 'es';
    const [filas] = await db.query(
        `SELECT id_contenido, titulo_${columna} AS titulo, texto_${columna} AS texto, titulo_es, texto_es
         FROM contenido WHERE id_contenido IN (?) ORDER BY id_contenido`,
        [SECCIONES_CONDICIONES]
    );
    if (!filas.length) return null;
    // A section not translated yet is shown in Spanish on the site, so that is what was read
    const texto = filas.map((f: any) => `<h3>${f.titulo || f.titulo_es || ''}</h3>\n${f.texto || f.texto_es || ''}`).join('\n\n');
    const hash = crypto.createHash('sha256').update(`${columna}\n${texto}`).digest('hex');
    await db.query(
        `INSERT IGNORE INTO condiciones_versiones (hash, idioma, texto) VALUES (?, ?, ?)`,
        [hash, columna, texto]
    );
    const [[version]] = await db.query(`SELECT id_version FROM condiciones_versiones WHERE hash = ?`, [hash]);
    return version?.id_version ?? null;
}
