-- The two events created by 015_eventos.sql are no longer needed: the Node server does
-- the same work in mantenerCalendario() (src/api/utils/calendario.ts), and the booking
-- endpoint enforces the first bookable day itself (src/api/utils/fechas.ts).
-- Applied only after that code is live, so there is never a release without either.
DROP EVENT IF EXISTS finalizar_reservas;
DROP EVENT IF EXISTS cerrar_dias_pasados;
