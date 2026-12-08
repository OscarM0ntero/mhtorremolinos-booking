-- Migration: when the guest accepted the booking terms.
--
-- The form checkbox proves that the form had a checkbox; this column is what
-- shows that a specific booking was made after accepting the terms, and when.
-- The timestamp is set by the server with NOW(), not by the browser: the client's clock
-- can be tampered with and would not count as evidence.
--
-- It stays NULL for bookings made before this change, which is correct: for those the
-- acceptance is not recorded, and filling it in would be making the data up.

ALTER TABLE `reservas`
  ADD COLUMN `condiciones_aceptadas` datetime DEFAULT NULL AFTER `token_acceso`;
