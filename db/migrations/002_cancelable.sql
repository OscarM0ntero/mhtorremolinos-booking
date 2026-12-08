-- Migration: cancelable flag on the disponibilidad table
-- Apply with: mysql -u <user> -p mhtorremolinos < db/migrations/002_cancelable.sql

ALTER TABLE `disponibilidad`
  ADD COLUMN `cancelable` TINYINT(1) NOT NULL DEFAULT 1
    COMMENT '1 = cancelable, 0 = solo tarifa no cancelable'
  AFTER `estado`;
