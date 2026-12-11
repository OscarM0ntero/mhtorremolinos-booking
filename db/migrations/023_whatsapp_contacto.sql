-- WhatsApp number shown on the contact page.
--
-- Empty by default, so nothing changes until a number is set in /admin -> Configuración: the
-- number on the site is a personal one, so showing it as a WhatsApp chat is the owners' choice.
-- The contact page reads it as a public setting and links to https://wa.me/<digits>.

INSERT INTO configuracion (clave, valor, descripcion)
VALUES ('whatsapp', '', 'Número de WhatsApp de la página de contacto (vacío = no se muestra)')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);
