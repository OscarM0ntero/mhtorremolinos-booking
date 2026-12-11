-- Booking rules and content fixes.
--
-- 1) New settings, editable from /admin → Configuración:
--    - max_noches: longest stay that can be booked online (60 by default). Stays of more than
--      30 nights are exempt from VAT; beyond two months in a row they fall outside the tourist
--      dwelling rules (Decreto 28/2016) and are a seasonal let under the LAU, so they are
--      arranged by email instead.
--    - max_noches_cancelable: stays longer than this (30 by default) can only be booked with the
--      non-refundable rate.
--    - iva_porcentaje: VAT included in the price of stays of up to 30 nights. Since 1 December
--      2026 (Real Decreto-ley 29/2026) these stays are no longer exempt and pay the reduced 10 %.
-- 2) reservas.iva_pct: the VAT rate included in each booking, copied when it is made, like the
--    other conditions. NULL for bookings made before this release, which showed "exempt".
-- 3) Content of the apartment page that contradicted the booking form and the terms: the cot is
--    for babies under 3, only one pet is allowed, and the pool belongs to the community.
-- 4) The Booking.com score badge links to the listing (it was an <a> without href).
--
-- Everything is added or replaced in place: the release that is live keeps working with it.

INSERT INTO configuracion (clave, valor, descripcion)
VALUES ('max_noches', '60', 'Estancia máxima (noches) que se puede reservar en la web')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);

INSERT INTO configuracion (clave, valor, descripcion)
VALUES ('max_noches_cancelable', '30', 'Estancias más largas que esto (noches) solo con tarifa no cancelable')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);

INSERT INTO configuracion (clave, valor, descripcion)
VALUES ('iva_porcentaje', '10', 'IVA incluido en el precio de las estancias de hasta 30 noches (%)')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);

ALTER TABLE reservas
    ADD COLUMN IF NOT EXISTS iva_pct DECIMAL(4,2) NULL DEFAULT NULL
        COMMENT 'VAT included in precio_total (%); NULL for bookings made before it was recorded'
        AFTER precio_total;

-- Cot: under 3 years old, as in the booking form and the terms (id 14, "Distribución")
UPDATE contenido SET
    texto_es = REPLACE(texto_es, 'bebé menor de 2 años', 'bebé menor de 3 años'),
    texto_en = REPLACE(texto_en, 'babies under 2 years old', 'babies under 3 years old'),
    texto_de = REPLACE(texto_de, 'Babys unter 2 Jahren', 'Babys unter 3 Jahren'),
    texto_no = REPLACE(texto_no, 'barn under 2 år', 'barn under 3 år')
WHERE id_contenido = 14;

-- One pet per booking (id 16, "Mascotas"). Only the known sentence is replaced, so a text
-- already rewritten from the panel is left as it is.
UPDATE contenido SET texto_es = '<p>Se admite <strong>una mascota</strong> (perro, gato u otro animal doméstico) por reserva, indicándolo al reservar, con un suplemento de 10 €/noche. Los perros de asistencia no pagan suplemento.</p>'
WHERE id_contenido = 16 AND texto_es = '<p>Se admiten mascotas bajo petición y con una tarifa extra de +10€/noche.</p>';
UPDATE contenido SET texto_en = '<p><strong>One pet</strong> (dog, cat or other domestic animal) is allowed per booking. Add it when you book; the supplement is €10/night. Assistance dogs stay free of charge.</p>'
WHERE id_contenido = 16 AND texto_en = '<p>Pets are allowed upon request and with an additional fee of +10€/night.</p>';
UPDATE contenido SET texto_de = '<p>Pro Buchung ist <strong>ein Haustier</strong> (Hund, Katze oder anderes Haustier) erlaubt. Bitte bei der Buchung angeben; der Zuschlag beträgt 10 €/Nacht. Assistenzhunde sind kostenlos.</p>'
WHERE id_contenido = 16 AND texto_de = '<p>Haustiere sind auf Anfrage erlaubt und es fällt eine zusätzliche Gebühr von +10 €/Nacht an.</p>';
UPDATE contenido SET texto_no = '<p><strong>Ett kjæledyr</strong> (hund, katt eller annet husdyr) er tillatt per bestilling. Oppgi det når du bestiller; tillegget er 10 €/natt. Førerhunder og assistansehunder bor gratis.</p>'
WHERE id_contenido = 16 AND texto_no = '<p>Kjæledyr er tillatt på forespørsel mot et tillegg på +10 €/natt.</p>';

-- The pool and the garden belong to the residential community, they are not private (id 15)
UPDATE contenido SET
    texto_es = REPLACE(texto_es, 'Piscina y jardín privados', 'Piscina y jardín de la urbanización'),
    texto_en = REPLACE(texto_en, 'Private pool and garden', 'Community pool and garden'),
    texto_de = REPLACE(texto_de, 'Privater Pool und Garten', 'Gemeinschaftspool und -garten'),
    texto_no = REPLACE(texto_no, 'Privat basseng og hage', 'Felles basseng og hage')
WHERE id_contenido = 15;

-- Pool season (id 17): looked after from June to September, usually ready from May to October
UPDATE contenido SET
    texto_es = REPLACE(texto_es, '<strong>Piscina al aire libre:</strong> de temporada y apta para todas las edades',
        '<strong>Piscina al aire libre de la urbanización:</strong> de junio a septiembre (normalmente lista desde mayo y hasta octubre, según el tiempo)'),
    texto_en = REPLACE(texto_en, '<strong>Outdoor pool:</strong> seasonal and suitable for all ages',
        '<strong>Outdoor community pool:</strong> June to September (usually ready from May until October, weather permitting)'),
    texto_de = REPLACE(texto_de, '<strong>Freibad:</strong> saisonal und für alle Altersgruppen geeignet',
        '<strong>Gemeinschafts-Freibad:</strong> Juni bis September (je nach Wetter meist schon ab Mai und bis Oktober)'),
    texto_no = REPLACE(texto_no, '<strong>Utendørs basseng:</strong> sesongbasert og egnet for alle aldre',
        '<strong>Utendørs fellesbasseng:</strong> juni til september (vanligvis klart fra mai og til oktober, avhengig av været)')
WHERE id_contenido = 17;

-- Booking.com score badge (id 11): the number links to the listing
UPDATE contenido SET
    texto_es = REPLACE(texto_es, '<a>', '<a href="https://www.booking.com/hotel/es/m-amp-h-torremolinos.html" target="_blank" rel="noopener">'),
    texto_en = REPLACE(texto_en, '<a>', '<a href="https://www.booking.com/hotel/es/m-amp-h-torremolinos.html" target="_blank" rel="noopener">'),
    texto_de = REPLACE(texto_de, '<a>', '<a href="https://www.booking.com/hotel/es/m-amp-h-torremolinos.html" target="_blank" rel="noopener">'),
    texto_no = REPLACE(texto_no, '<a>', '<a href="https://www.booking.com/hotel/es/m-amp-h-torremolinos.html" target="_blank" rel="noopener">')
WHERE id_contenido = 11;

-- Booking terms (id 23): long stays only with the non-refundable rate. Appended to the flexible
-- rate paragraph, only where it still ends with the known sentence.
UPDATE contenido SET
    texto_es = REPLACE(texto_es, 'Pasado ese plazo, o en caso de no presentarse, no procede devolución.</li>',
        'Pasado ese plazo, o en caso de no presentarse, no procede devolución. Las estancias largas, a partir del número de noches que se indique en el formulario de reserva, solo admiten la tarifa no cancelable.</li>'),
    texto_en = REPLACE(texto_en, 'After that deadline, or in the event of a no-show, no refund is due.</li>',
        'After that deadline, or in the event of a no-show, no refund is due. Long stays, from the number of nights stated on the booking form, can only be booked with the non-refundable rate.</li>'),
    texto_de = REPLACE(texto_de, 'Nach Ablauf dieser Frist oder bei Nichtanreise besteht kein Anspruch auf Erstattung.</li>',
        'Nach Ablauf dieser Frist oder bei Nichtanreise besteht kein Anspruch auf Erstattung. Lange Aufenthalte, ab der im Buchungsformular angegebenen Anzahl von Nächten, können nur zum nicht stornierbaren Tarif gebucht werden.</li>'),
    texto_no = REPLACE(texto_no, 'Etter fristen, eller ved manglende ankomst, gis ingen refusjon.</li>',
        'Etter fristen, eller ved manglende ankomst, gis ingen refusjon. Lange opphold, fra det antallet netter som er angitt i bestillingsskjemaet, kan bare bestilles med ikke-refunderbar pris.</li>')
WHERE id_contenido = 23;
