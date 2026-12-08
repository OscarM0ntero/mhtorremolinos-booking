-- Migration: internal admin note on bookings.
-- It is private: never shown to the guest on /reserva/:token or in any email.

ALTER TABLE `reservas`
  ADD COLUMN `nota_admin` text COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `nota_adicional`;
