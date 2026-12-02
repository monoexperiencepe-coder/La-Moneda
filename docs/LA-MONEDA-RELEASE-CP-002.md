# LA-MONEDA-RELEASE-CP-002 — FINAL BUILD PREPARATION

**Fecha:** 2026-12-02  
**Baseline repo:** `abef4d9` → **HEAD final** (ver T07)  
**Estado:** **READY FOR DATABASE MIGRATION AND MANUAL UAT**

---

## T01 — Puente financiero (`prestamoCashBridge.ts`)

| Requisito | Estado |
|-----------|--------|
| Un ingreso/gasto no acredita múltiples préstamos | `usedIngreso` / `usedGasto` |
| Moneda, empresa, importe y naturaleza | Filtros explícitos; garantías excluidas del desembolso |
| Sin certificar ambigüedades | Múltiples candidatos misma ventana → `ambiguousCount`, sin match |
| Compromisos ≠ efectivo | Solo tramos capital; intereses vía gastos financieros en ledger |
| Bloqueo sin evidencia | Sin par → no suma a caja; avisos en confiabilidad / Resumen |

**Pruebas puente:** 5 casos en `prestamo_cash_bridge_test.mjs`.

---

## T02 — Commits locales (sin push)

1. `feat(finance): integrate enterprise cash flow, ROI, XIRR and executive dashboard`
2. `feat(database): add cash reconciliation and financial valuation migrations`
3. `docs(finance): preserve financial intelligence checkpoints and release evidence`

**Excluido del versionado:** `.env`, `node_modules`, `supabase/.temp/*`, cachés, `scripts/audit_vehicle_ids_output.json`, `docs/audit-artifacts/`, `docs/DISK-RECOVERY-01.md` (preservados solo en disco local si aplica).

---

## T03 — Dependencias y disco

- `node_modules` **reutilizado** — sin `npm install`.
- Espacio libre C: **~9.36 GB** antes del build; sin instalación adicional.

---

## T04 — Build y pruebas

```text
node scripts/fi_lite_tests_consolidated.mjs
npm run build
```

| Suite | Resultado |
|-------|-----------|
| cash_flow | 15 PASS |
| xirr | 6 PASS |
| roi | 4 PASS |
| prestamo_bridge | 5 PASS |
| loans static | 1 PASS |
| **Total** | **31 checks — ALL PASS** |
| `tsc -b && vite build` | **PASS** |

**Corrección mínima de compilación (documentada):**

- `Gasto.moneda` opcional en `src/data/types.ts` (alineado con uso PEN/USD en motores FI).
- Retorno de `prestamoCashBridge`: copia mutable de `movements` (`[...movements]`).

---

## T05 — Servidor local

Tras build satisfactorio: `npm run dev` (Vite). URL típica: **http://localhost:5173/**

| Ruta | Vista |
|------|--------|
| `/finanzas/financiamiento/prestamos` | Préstamos (LOANS-CP-003) |
| `/finanzas/caja` | Caja empresarial |
| `/finanzas/rentabilidad` | ROI / XIRR |
| `/finanzas/resumen` | Resumen + cuadro ejecutivo |

**Supabase (.env local):** proyecto ref **cqzwyckbhqfpgtbtizkr** — clasificado como **producción** en scripts `lm03_*` (`PROD_PROJECT_REF`). **No insertar datos de prueba** en sesión local.

---

## T06 — Migraciones (no aplicar en prod aún)

**Orden definitivo:**

1. `supabase/migration_cash_flow_b04_1_consolidated.sql`
2. `supabase/migration_roi_b05.sql`

**Aplicación (staging o ventana autorizada):**

1. SQL Editor → ejecutar archivo 1 completo → Run.
2. Verificación: `select to_regclass('public.empresa_cash_settings');` → debe devolver nombre de tabla.
3. Verificación: `select count(*) from information_schema.tables where table_schema='public' and table_name in ('empresa_cash_settings','empresa_cash_settings_audit','cash_reconciliations');` → `3`.
4. SQL Editor → ejecutar archivo 2 → Run.
5. Verificación: `select to_regclass('public.empresa_roi_terminal_valuations');`
6. Smoke RLS: usuario finanzas puede leer/insertar en tablas nuevas según políticas del script.

**Reversión:** `rollback_roi_b05.sql` luego `rollback_cash_flow_b04_1_consolidated.sql`.

Detalle: `supabase/FI_MIGRATION_RELEASE_ORDER.md`. **No usar** `migration_cash_flow_b03.sql` (deprecado).

---

## T07 — Bloqueos y pendientes

| Ítem | Nota |
|------|------|
| Migraciones SQL | Pendientes de aplicación en entorno no productivo o ventana prod |
| Puente préstamos | Enlaces ledger incompletos → caja no certificada hasta conciliar ingresos/gastos reales |
| TIR / valor terminal | Depende de valoraciones persistidas post B05 migration |
| Playwright / E2E | Fuera de alcance RELEASE-02 |
| Push / deploy | **No autorizado** |

---

## Checkpoints preservados

FI-CP-001 … FI-CP-006 · LOANS-CP-003 · RELEASE-CP-001 · **RELEASE-CP-002** (este documento).