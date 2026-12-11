-- WhatsApp number shown on the contact page, and a shorter contact intro.
--
-- Empty by default, so nothing changes until a number is set in /admin -> Configuración: the
-- number on the site is a personal one, so showing it as a WhatsApp chat is the owners' choice.
-- The contact page reads it as a public setting and links to https://wa.me/<digits>.

INSERT INTO configuracion (clave, valor, descripcion)
VALUES ('whatsapp', '', 'Número de WhatsApp de la página de contacto (vacío = no se muestra)')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);

-- The contact page now says "we will reply as soon as possible" next to the form, so the intro
-- (content 26) drops the same promise. REPLACE leaves the text alone if it was edited since.
UPDATE contenido SET
	texto_es = REPLACE(texto_es, ' Escríbenos y te responderemos lo antes posible.', ' Escríbenos.'),
	texto_en = REPLACE(texto_en, ' Write to us and we will get back to you as soon as possible.', ' Write to us.'),
	texto_de = REPLACE(texto_de, ' Schreiben Sie uns und wir antworten Ihnen so schnell wie möglich.', ' Schreiben Sie uns.'),
	texto_no = REPLACE(texto_no, ' Skriv til oss, så svarer vi deg så snart som mulig.', ' Skriv til oss.')
WHERE id_contenido = 26;
