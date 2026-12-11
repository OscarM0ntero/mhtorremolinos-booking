-- The exact booking terms each guest accepted.
--
-- reservas.condiciones_aceptadas (013) records when the box was ticked, and each booking copies the
-- figures it was made with (cancellation days and fee, discount, VAT, pet price). What was missing
-- is the wording: the terms live in `contenido` and can be edited from the panel at any time, so
-- after an edit there was no way to show what a guest had actually read.
--
-- condiciones_versiones keeps every wording that has been accepted at least once, in the language
-- it was shown in: sections "4. Condiciones de reserva" and "6. Ley aplicable y jurisdicción" of
-- the legal page. The server stores a version the first time a booking accepts it (identified by
-- the SHA-256 of its text, so unchanged terms are stored only once) and links the booking to it.
--
-- Additive and compatible with the release that is live while it runs. Bookings made before this
-- change keep id_condiciones_version NULL: what they read was not recorded, and copying today's
-- text into them would be making it up.

CREATE TABLE IF NOT EXISTS `condiciones_versiones` (
  `id_version` int(11) NOT NULL AUTO_INCREMENT,
  `hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `idioma` char(2) COLLATE utf8mb4_unicode_ci NOT NULL,
  `texto` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `creada` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_version`),
  UNIQUE KEY `uq_condiciones_hash` (`hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `reservas`
  ADD COLUMN IF NOT EXISTS `id_condiciones_version` int(11) DEFAULT NULL AFTER `condiciones_aceptadas`;
