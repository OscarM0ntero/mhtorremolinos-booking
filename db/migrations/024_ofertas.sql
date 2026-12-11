-- Custom offers: a closed price for some dates, sent to one guest by email.
--
-- For stays the booking form does not cover (longer than max_noches, or agreed by email at a
-- special price), the owners create an offer in /admin -> Ofertas: dates, total price, whether a
-- pet can come and for how much, their own conditions and how long the offer lasts. The guest gets
-- a private link (/offer/<token>), fills in their details and pays by card like any booking.
--
-- While the offer is pending its days are held: they are closed ('cerrada') with id_oferta set, so
-- the website and the channels (through the iCal export) stop selling them. If the offer expires or
-- is withdrawn, only the days it still holds are reopened.
--
-- Additive and compatible with the release that is live while it runs.

CREATE TABLE IF NOT EXISTS `ofertas` (
  `id_oferta` int(11) NOT NULL AUTO_INCREMENT,
  `token` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fecha_inicio` date NOT NULL,
  `fecha_fin` date NOT NULL,
  `precio_total` decimal(10,2) NOT NULL COMMENT 'Accommodation, VAT included when it applies',
  `mascota_permitida` tinyint(1) NOT NULL DEFAULT 0,
  `precio_mascota` decimal(10,2) NOT NULL DEFAULT 0.00 COMMENT 'For the whole stay, if the pet comes',
  `tipo_tarifa` enum('cancelable','no_cancelable') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'no_cancelable',
  `dias_cancelacion` int(11) DEFAULT NULL COMMENT 'Copied from the configuration when created',
  `comision_cancelacion_pct` decimal(5,2) DEFAULT NULL COMMENT 'Copied from the configuration when created',
  `condiciones` text COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Conditions of this offer, shown to the guest',
  `cliente_nombre` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cliente_email` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `idioma` char(2) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'es',
  `caduca` datetime NOT NULL,
  `estado` enum('pendiente','pagada','caducada','anulada') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pendiente',
  `id_reserva` int(11) DEFAULT NULL COMMENT 'The booking that paid it',
  `enviada` datetime DEFAULT NULL,
  `creada` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_oferta`),
  UNIQUE KEY `uq_ofertas_token` (`token`),
  KEY `idx_ofertas_estado` (`estado`, `caduca`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `reservas`
  ADD COLUMN IF NOT EXISTS `id_oferta` int(11) DEFAULT NULL COMMENT 'Custom offer it came from' AFTER `descuento_codigo`,
  ADD COLUMN IF NOT EXISTS `importe_mascota` decimal(10,2) DEFAULT NULL COMMENT 'Fixed pet price of an offer, instead of per night' AFTER `precio_mascota_noche`,
  ADD KEY IF NOT EXISTS `id_oferta` (`id_oferta`);

ALTER TABLE `disponibilidad`
  ADD COLUMN IF NOT EXISTS `id_oferta` int(11) DEFAULT NULL COMMENT 'Pending offer holding this day' AFTER `id_reserva`,
  ADD KEY IF NOT EXISTS `id_oferta` (`id_oferta`);
