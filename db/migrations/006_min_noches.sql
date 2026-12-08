-- Migration: minimum nights per booking
-- Adds the 'min_noches' configuration key (editable from /admin/configuracion).
-- The booking form and the backend reject bookings shorter than this value.

INSERT INTO configuracion (clave, valor, descripcion)
VALUES ('min_noches', '1', 'Mínimo de noches por reserva')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);
