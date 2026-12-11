-- Discount codes.
--
-- A code takes a percentage or a fixed amount off the accommodation (never off the pet
-- supplement). It works on both rates; on the non-refundable one it is applied after that rate's
-- discount, and each code can be kept off the non-refundable rate. Codes are managed from
-- /admin → Códigos, and each booking copies the code and the euros it took off, so editing or
-- deleting a code later does not change bookings already made.
--
-- Only adds a table and nullable columns: the release that is live keeps working with it.

CREATE TABLE IF NOT EXISTS codigos_descuento (
    id_codigo                 INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    codigo                    VARCHAR(30)   NOT NULL COMMENT 'Upper case, letters, digits and hyphens',
    campana                   VARCHAR(80)   NULL     COMMENT 'Free label to group codes, e.g. "Instagram Noruega invierno"',
    tipo                      ENUM('porcentaje', 'fijo') NOT NULL DEFAULT 'porcentaje',
    valor                     DECIMAL(8,2)  NOT NULL COMMENT 'Percentage (0-100) or euros',
    valido_desde              DATE          NULL     COMMENT 'First day the code can be used to book',
    valido_hasta              DATE          NULL     COMMENT 'Last day the code can be used to book',
    estancia_desde            DATE          NULL     COMMENT 'Every night of the stay must be on or after this day',
    estancia_hasta            DATE          NULL     COMMENT 'Every night of the stay must be on or before this day',
    min_noches                INT UNSIGNED  NULL,
    max_usos                  INT UNSIGNED  NULL     COMMENT 'Bookings that can use it; NULL = no limit',
    acumulable_no_cancelable  TINYINT(1)    NOT NULL DEFAULT 1 COMMENT 'Also valid with the non-refundable rate',
    activo                    TINYINT(1)    NOT NULL DEFAULT 1,
    creado_en                 TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_codigo),
    UNIQUE KEY codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE reservas
    ADD COLUMN IF NOT EXISTS id_codigo INT UNSIGNED NULL DEFAULT NULL
        COMMENT 'Discount code used (codigos_descuento.id_codigo)' AFTER iva_pct,
    ADD COLUMN IF NOT EXISTS codigo_descuento VARCHAR(30) NULL DEFAULT NULL
        COMMENT 'Copy of the code as it was when booking' AFTER id_codigo,
    ADD COLUMN IF NOT EXISTS descuento_codigo DECIMAL(10,2) NULL DEFAULT NULL
        COMMENT 'Euros the code took off' AFTER codigo_descuento,
    ADD KEY IF NOT EXISTS id_codigo (id_codigo);
