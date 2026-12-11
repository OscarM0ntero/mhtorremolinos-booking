-- Home slogan (contenido id 1): the concrete facts a visitor compares (pool, distance to the
-- beach, bedrooms, capacity) instead of "For an ideal vacation". Only replaced if it is still
-- the original text, so a slogan already rewritten from the panel is left as it is.

UPDATE contenido SET
    texto_es = 'Apartamento con piscina a 700 m de la playa de La Carihuela · 3 dormitorios · 5 huéspedes y un bebé',
    texto_en = 'Apartment with a pool, 700 m from La Carihuela beach · 3 bedrooms · 5 guests and a baby',
    texto_de = 'Ferienwohnung mit Pool, 700 m vom Strand La Carihuela · 3 Schlafzimmer · 5 Gäste und ein Baby',
    texto_no = 'Leilighet med basseng, 700 m fra La Carihuela-stranden · 3 soverom · 5 gjester og en baby'
WHERE id_contenido = 1
  AND texto_es = 'Para unas vacaciones ideales.';
