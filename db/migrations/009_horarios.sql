-- Migration: check-in and check-out times, configurable from /admin/configuracion.
-- Shown in the booking form, on the booking management page and in the emails.

INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('hora_checkin', '16:00', 'Hora de entrada (check-in)'),
  ('hora_checkout', '11:00', 'Hora de salida (check-out)')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);
