-- Lavado de cara del frontend publico.
-- Los textos viven en la tabla 'contenido', no en el codigo, porque son editables
-- desde el panel /admin. Esta migracion solo mueve contenido, no toca estructura.

-- 1) Badge de la puntuacion de Booking (id 11).
--    Antes el 9,8 iba incrustado dentro de la frase (<h1>CON UNA PUNTUACION DE
--    <a>9,8</a> EN BOOKING.COM</h1>): a 72px partia la linea en dos y se leia a
--    trompicones. Ahora el numero es hermano del texto, asi el CSS lo compone a dos
--    columnas (numero grande a la izquierda, frase a la derecha).
--    Ademas pasa de h1 a h2: el h1 de la home es el de la seccion de bienvenida, y
--    este badge no es un encabezado de la pagina.
UPDATE contenido SET
    texto_es = '<a>9,8</a><h2>PUNTUACIÓN<br>EN BOOKING.COM</h2>',
    texto_en = '<a>9.8</a><h2>SCORE<br>ON BOOKING.COM</h2>',
    texto_de = '<a>9,8</a><h2>BEWERTUNG<br>AUF BOOKING.COM</h2>',
    texto_no = '<a>9,8</a><h2>POENGSUM<br>PÅ BOOKING.COM</h2>'
WHERE id_contenido = 11;

-- 2) El lema de la home (id 5) va sin tilde en castellano: 'RELAJATE. DISFRUTA.'.
UPDATE contenido SET titulo_es = 'RELÁJATE. DISFRUTA.' WHERE id_contenido = 5;
