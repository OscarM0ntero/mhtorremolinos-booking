-- Migration: Stripe payments + booking access token
-- New columns in `reservas`:
--   stripe_checkout_session_id  Stripe Checkout session id
--   stripe_payment_intent_id    PaymentIntent id (needed for refunds)
--   estado_pago                 pendiente | pagado | reembolsado
--   importe_pagado              amount actually charged by Stripe
--   token_acceso                random token for the booking management link

ALTER TABLE `reservas`
  ADD COLUMN `stripe_checkout_session_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `estado_reserva`,
  ADD COLUMN `stripe_payment_intent_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `stripe_checkout_session_id`,
  ADD COLUMN `estado_pago` enum('pendiente','pagado','reembolsado') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pendiente' AFTER `stripe_payment_intent_id`,
  ADD COLUMN `importe_pagado` decimal(10,2) DEFAULT NULL AFTER `estado_pago`,
  ADD COLUMN `token_acceso` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `importe_pagado`,
  ADD UNIQUE KEY `token_acceso` (`token_acceso`);

-- Access token for existing bookings
UPDATE `reservas` SET `token_acceso` = SHA2(CONCAT(UUID(), RAND(), id_reserva), 256) WHERE `token_acceso` IS NULL;

-- Past confirmed/finished bookings are considered paid (by bank transfer)
UPDATE `reservas` SET `estado_pago` = 'pagado', `importe_pagado` = `precio_total`
WHERE `estado_reserva` IN ('Confirmada', 'Finalizada') AND `estado_pago` = 'pendiente';
