-- Migration: non-refundable cancellation fees.
--
-- When a booking is cancelled Stripe does NOT return its fee, so the owner would lose
-- all of it. A percentage of the amount is withheld, and disclosed before payment.
--
--   configuracion.comision_cancelacion  → percentage withheld (editable in /admin)
--   reservas.comision_cancelacion_pct   → copy of the percentage in force when booking, so
--                                          changing it later does not alter existing bookings
--   reservas.comision_stripe            → actual fee charged by Stripe (bookkeeping only,
--                                          not used to compute the refund)

INSERT INTO configuracion (clave, valor, descripcion)
VALUES ('comision_cancelacion', '2.00', 'Porcentaje del importe que se retiene al cancelar (gastos de cancelación)')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);

ALTER TABLE `reservas`
  ADD COLUMN `comision_cancelacion_pct` decimal(5,2) NOT NULL DEFAULT '0.00' AFTER `descuento_aplicado`,
  ADD COLUMN `comision_stripe` decimal(10,2) DEFAULT NULL AFTER `importe_pagado`;

-- The description of dias_cancelacion still said "free of charge", which stopped being true
-- when cancellation fees were introduced. Only the administrator sees it.
UPDATE configuracion
SET descripcion = 'Días antes de la llegada hasta los que se admite la cancelación (se retienen los gastos de cancelación)'
WHERE clave = 'dias_cancelacion';
