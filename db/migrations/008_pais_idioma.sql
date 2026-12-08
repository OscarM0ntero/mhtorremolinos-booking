-- Migration: guest country and language (to know which language to write in and where guests come from)
--   cliente_idioma  language the guest used on the website when booking (es/en/de/no)
--   cliente_pais    2-letter ISO code from Stripe (billing address
--                   or, if missing, the card's issuing country)

ALTER TABLE `reservas`
  ADD COLUMN `cliente_idioma` varchar(5) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `cliente_telefono`,
  ADD COLUMN `cliente_pais` varchar(2) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `cliente_idioma`;
