# Orden de migraciones FI (staging / producción — NO ejecutar sin autorización)

## 1. Paquete caja B04.1

**Archivo:** `migration_cash_flow_b04_1_consolidated.sql`  
**Rollback:** `rollback_cash_flow_b04_1_consolidated.sql`

Tablas: `empresa_cash_settings`, `empresa_cash_settings_audit`, `cash_reconciliations`

## 2. Valor terminal ROI B05

**Archivo:** `migration_roi_b05.sql`  
**Rollback:** `rollback_roi_b05.sql`

Tabla: `empresa_roi_terminal_valuations`

## Dependencias

- Ambos requieren `public.empresas`, `auth.users`, funciones RLS `is_active_user()` y `current_user_empresa_id()` ya presentes en el proyecto.
- **Sin orden obligatorio** entre caja y ROI (tablas independientes). Recomendado: **caja primero**, luego ROI.

## Aplicación Supabase (staging)

1. SQL Editor → pegar `migration_cash_flow_b04_1_consolidated.sql` → Run.
2. Verificar: `select to_regclass('public.empresa_cash_settings');`
3. SQL Editor → `migration_roi_b05.sql` → Run.
4. Smoke: usuario admin/socio/contador puede `insert` en las tres tablas de caja y en valoraciones.

## Reversión

Ejecutar rollbacks en orden inverso (ROI, luego caja). **Pérdida** de aperturas, conciliaciones y valoraciones guardadas (no afecta ingresos/gastos).

## Duplicados

- Conciliaciones: **varios cierres** por periodo/moneda permitidos (historial DEC-013).
- Apertura: **única fila** por `empresa_id` (índice único).

## Precisión

`numeric(19,4)` en importes monetarios.