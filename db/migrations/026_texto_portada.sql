-- Text under the slogan of the home page (contenido id 1): one line, without the name of the beach
-- (visitors from abroad do not know it) or the number of guests. Only replaced if it is still the
-- text of migration 021, so one already rewritten from the panel is left as it is.

UPDATE contenido SET
    texto_es = 'Tres dormitorios, terraza al jardín y piscina, a 700 m de la playa',
    texto_en = 'Three bedrooms, a garden terrace and a pool, 700 m from the beach',
    texto_de = 'Drei Schlafzimmer, Terrasse zum Garten und Pool, 700 m vom Strand',
    texto_no = 'Tre soverom, terrasse mot hagen og basseng, 700 m fra stranden'
WHERE id_contenido = 1
  AND texto_es = 'Apartamento con piscina a 700 m de la playa de La Carihuela · 3 dormitorios · 5 huéspedes y un bebé';
