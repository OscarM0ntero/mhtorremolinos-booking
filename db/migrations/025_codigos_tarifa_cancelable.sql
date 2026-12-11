-- Discount codes: every code now works with the non-refundable rate, and the flexible
-- (cancellable) rate only takes the codes marked for it.
--
-- Until now it was the other way round: codes worked on both rates unless they were kept off the
-- non-refundable one (acumulable_no_cancelable). The new flag valido_cancelable says whether a code
-- also works with the cancellable rate. Codes that already exist keep working with it, so nothing
-- a guest was promised changes; new ones are non-refundable only unless the panel says otherwise.
--
-- acumulable_no_cancelable is no longer read by the new release. It stays (set to 1) so that the
-- release live while this migration runs keeps accepting every code on the non-refundable rate;
-- it can be dropped in a later migration.

ALTER TABLE codigos_descuento
    ADD COLUMN IF NOT EXISTS valido_cancelable TINYINT(1) NOT NULL DEFAULT 0
        COMMENT 'Also valid with the cancellable (flexible) rate; every code works with the non-refundable one'
        AFTER acumulable_no_cancelable;

UPDATE codigos_descuento SET valido_cancelable = 1, acumulable_no_cancelable = 1;
