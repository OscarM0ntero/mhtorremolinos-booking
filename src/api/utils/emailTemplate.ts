const LOCALES: Record<string, string> = { es: 'es-ES', en: 'en-GB', de: 'de-DE', no: 'nb-NO' };

// Shared email layout: M&H Torremolinos header, body and footer.
// Every email must use it so they all look the same.
// Full document, not a fragment: without <!DOCTYPE>/<html>/<head> each email client
// re-wraps the <body> its own way and breaks the layout (the footer came out narrow and
// shifted). The explicit charset is what makes € and accented letters arrive intact.
export function plantillaEmail(contenido: string, idioma = 'es'): string {
    return `<!DOCTYPE html>
<html lang="${LOCALES[idioma] ? idioma : 'es'}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    <title>M&amp;H Torremolinos</title>
  </head>
  <body style="margin:0;padding:0;background:#f4f4f0;font-family:Arial,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f4f0;padding:32px 0;">
        <tr><td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:10px;overflow:hidden;max-width:600px;width:100%;">
            <tr><td width="600" style="background:#3F4B3A;padding:28px 40px;text-align:center;">
              <h1 style="margin:0;font-family:Georgia,serif;color:#ffffff;font-size:22px;letter-spacing:1px;">M&amp;H Torremolinos</h1>
              <p style="margin:6px 0 0;color:#b8c4b3;font-size:13px;">Calle Loma de los Riscos 117 · Torremolinos, Málaga</p>
            </td></tr>
            <tr><td width="600" style="padding:36px 40px;">${contenido}</td></tr>
            <tr><td width="600" style="background:#f5f8f3;padding:20px 40px;text-align:center;border-top:1px solid #e0e0d8;">
              <p style="margin:0;font-size:13px;color:#888;">M&amp;H Torremolinos · <a href="mailto:info@mhtorremolinos.com" style="color:#3F4B3A;text-decoration:none;">info@mhtorremolinos.com</a></p>
            </td></tr>
          </table>
        </td></tr>
      </table>
  </body>
</html>`;
}

// Two-column table (label / value) with alternating rows, for the booking details
export function filaEmail(etiqueta: string, valor: string, alterna = false): string {
    return `<tr${alterna ? ' style="background:#f5f8f3;"' : ''}>
        <td style="padding:10px 14px;color:#555;width:45%;">${etiqueta}</td>
        <td style="padding:10px 14px;font-weight:700;text-align:right;">${valor}</td>
    </tr>`;
}

// Amounts in the guest's language format: in the emails they came out as 940.00€,
// with a decimal point and no space, while the website showed 940,00 €.

export function importeEmail(valor: number | string, idioma?: string): string {
    const n = Number(valor) || 0;
    const locale = LOCALES[idioma || 'en'] || 'en-GB';
    return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(n);
}

// The percentage comes from MySQL as '2.00'; the text should say "2%", not "2.00%"
export function porcentajeEmail(pct: number | string): string {
    return String(Number(pct) || 0);
}

// Text typed by guests or visitors (name, note, contact message) goes into the HTML of the emails.
// Without escaping, anyone could put links or markup into the emails the administrators receive.
export function escaparHtml(texto: unknown): string {
    return String(texto ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Long date in the guest's language: "lunes, 15 de marzo de 2027" instead of "15-03-2027".
// The stored dates are calendar days, so they are read in UTC to avoid shifting a day.
export function fechaLarga(fecha: string | Date, idioma?: string | null): string {
    const d = fechaDia(fecha);
    const locale = LOCALES[idioma || 'en'] || 'en-GB';
    return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
}

// Short date in the guest's language (15/03/2027, 15.03.2027...)
export function fechaCorta(fecha: string | Date, idioma?: string | null): string {
    const locale = LOCALES[idioma || 'en'] || 'en-GB';
    return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(fechaDia(fecha));
}

// A booking date as midnight UTC of its calendar day, whatever the time zone of the server
function fechaDia(fecha: string | Date): Date {
    const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

// Plain-text version of an email, sent next to the HTML one: some clients and spam filters
// rely on it, and without it the email reads as a block of markup in text-only readers.
export function textoPlano(html: string): string {
    return html
        .replace(/<head[\s\S]*?<\/head>/gi, '')
        .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, url, txt) => {
            const limpio = txt.replace(/<[^>]+>/g, '').trim();
            return url.startsWith('mailto:') || limpio === url ? limpio : `${limpio} (${url})`;
        })
        .replace(/<\/(td)>/gi, '  ')
        .replace(/<(br|\/p|\/tr|\/h[1-6]|\/div|\/li)[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#64;/g, '@')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
