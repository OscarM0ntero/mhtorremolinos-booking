-- Database events, versioned here so they no longer depend on who created them.
-- Until now they existed only in the production database, created from phpMyAdmin with
-- DEFINER `phpmyadmin`@`localhost`, a user that does not exist on the new server. Created by
-- this migration, their DEFINER is the user that runs the migrations. They need event_scheduler=ON.

-- Replaced by asegurarCalendario() in the Node server, which fills the calendar 12 months ahead
-- every 6 hours (see 003_precio_base.sql). The production database still had both.
DROP EVENT IF EXISTS extender_calendario;
DROP PROCEDURE IF EXISTS generar_disponibilidad_12_meses;

-- Confirmed bookings become 'Finalizada' once their check-out day has arrived.
DROP EVENT IF EXISTS finalizar_reservas;
CREATE EVENT finalizar_reservas
	ON SCHEDULE EVERY 1 DAY STARTS '2024-06-01 12:00:00'
	ON COMPLETION NOT PRESERVE ENABLE
	DO UPDATE reservas SET estado_reserva = 'Finalizada'
		WHERE estado_reserva = 'Confirmada' AND fecha_fin <= CURDATE();

-- Past days, today included, can no longer be booked.
DROP EVENT IF EXISTS cerrar_dias_pasados;
CREATE EVENT cerrar_dias_pasados
	ON SCHEDULE EVERY 12 HOUR STARTS '2025-06-01 02:01:00'
	ON COMPLETION NOT PRESERVE ENABLE
	DO UPDATE disponibilidad SET estado = 'cerrada'
		WHERE DATE(fecha) <= CURDATE();
