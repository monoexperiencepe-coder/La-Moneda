-- Rollback del paquete consolidado B04.1 (solo tras prueba en staging).

drop table if exists public.cash_reconciliations;
drop table if exists public.empresa_cash_settings_audit;
drop table if exists public.empresa_cash_settings;
drop function if exists public.touch_empresa_cash_settings();