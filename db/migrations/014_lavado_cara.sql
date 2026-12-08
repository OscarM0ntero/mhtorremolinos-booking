-- Public frontend facelift.
-- Texts live in the 'contenido' table, not in the code, because they are editable
-- from the /admin panel. This migration only moves content, it does not change the schema.

-- 1) Booking.com score badge (id 11).
--    The 9.8 used to be embedded in the sentence (<h1>CON UNA PUNTUACION DE
--    <a>9,8</a> EN BOOKING.COM</h1>): at 72px it broke the line in two and read
--    awkwardly. The number is now a sibling of the text, so the CSS lays it out in two
--    columns (big number on the left, sentence on the right).
--    It also goes from h1 to h2: the home page h1 is the welcome section one, and
--    this badge is not a page heading.
UPDATE contenido SET
    texto_es = '<a>9,8</a><h2>PUNTUACIÓN<br>EN BOOKING.COM</h2>',
    texto_en = '<a>9.8</a><h2>SCORE<br>ON BOOKING.COM</h2>',
    texto_de = '<a>9,8</a><h2>BEWERTUNG<br>AUF BOOKING.COM</h2>',
    texto_no = '<a>9,8</a><h2>POENGSUM<br>PÅ BOOKING.COM</h2>'
WHERE id_contenido = 11;

-- 2) The home page slogan (id 5) goes without an accent in Spanish: 'RELAJATE. DISFRUTA.'.
UPDATE contenido SET titulo_es = 'RELÁJATE. DISFRUTA.' WHERE id_contenido = 5;
