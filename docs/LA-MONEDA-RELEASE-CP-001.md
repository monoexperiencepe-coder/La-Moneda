# LA-MONEDA-RELEASE-CP-001 — FINAL GATE

**Fecha:** 2026-12-02  
**HEAD:** `abef4d9` (préstamos integrados) · **FI local sin commit**

---

## T01 — Puente Préstamos ↔ Caja (implementado)

| Concepto | Tratamiento |
|----------|-------------|
| `prestamos_tramos` / timeline | **Compromiso de capital** (creación, aumento, amortización, retiro) |
| Intereses estimados / cuotas | **Excluidos** del puente (solo gastos `financiero` en ledger) |
| Desembolso efectivo | Debe existir **ingreso** (fecha/monto ±1 día, misma moneda) |
| Devolución capital | Debe existir **gasto financiero** (o motivo préstamo) |
| Sin par en ledger | **No se suma** a caja; bloquea certificación |
| Doble conteo | **Evitado**: el motor de caja no replica tramos; solo concilia cobertura |

**Código:** `src/utils/prestamoCashBridge.ts` · integrado en `cashFlowEngine` y UI Caja/Resumen.

**Procedimiento propietario (sin movimientos ficticios):**

1. Al recibir un préstamo, registrar **Ingreso** (extraordinario o acordado) con fecha y monto del tramo.
2. Al devolver capital, registrar **Gasto financiero** con la misma fecha/monto.
3. Los pagos de **solo intereses** → Gastos financieros (no reducen capital en módulo Préstamos).
4. Revisar aviso rojo en **Caja** si hay tramos sin par.

---

## T02 — Migraciones (no ejecutadas en prod)

Ver `supabase/FI_MIGRATION_RELEASE_ORDER.md`.  
**No usar** `migration_cash_flow_b03.sql` (deprecado).

**Staging (cuando exista proyecto Supabase no productivo):**

1. Confirmar URL en `.env` / panel (no asumir staging).
2. SQL Editor → `migration_cash_flow_b04_1_consolidated.sql`
3. SQL Editor → `migration_roi_b05.sql`
4. Smoke: insert apertura + conciliación + valoración con usuario finanzas.

**Reversión:** rollbacks en orden inverso.

---

## T03 — Validación técnica

```text
node scripts/fi_lite_tests_consolidated.mjs
```

| Suite | Casos |
|-------|-------|
| cash_flow | 15 |
| xirr | 6 |
| roi | 4 |
| prestamo_bridge | 3 |
| loans static | 1 |
| **Total** | **29** |

Typecheck: ejecutar `npm run typecheck` o `npx tsc --noEmit` solo si ya existe `node_modules` (no `npm install` en este gate).

---

## T04 — Revisión manual local

Si `node_modules` presente: `npm run dev` → típicamente **http://localhost:5173**

| Ruta | Revisión |
|------|----------|
| `/finanzas/resumen` | Cuadro ejecutivo + cascada |
| `/finanzas/caja` | Apertura, flujo, puente préstamos |
| `/finanzas/inversiones` | Acceso ROI |
| `/finanzas/rentabilidad` | ROI/TIR estados |
| `/finanzas/prestamos` | Buscar ASB + totales pie (LOANS-CP-003) |

**Bloqueo INICIALIZANDO:** revisar consola Vite, `VITE_SUPABASE_URL`, sesión; fuera de alcance si requiere credenciales prod.

---

## T05 — Checklist propietario

Ver `docs/LA-MONEDA-FI-GUIA-PROPIETARIO.md` + ítem préstamos en T01.

---

## T06 — Archivos preparados para commit (sin ejecutar)

### Código funcional
- `src/utils/prestamoCashBridge.ts`
- `src/utils/cashFlowEngine.ts`, `cashReliability.ts`
- `src/utils/xirrEngine.ts`, `roiCapitalIntelligence.ts`
- `src/services/cash*.ts`, `roiValuationService.ts`
- `src/pages/Finanzas/Caja.tsx`, `RentabilidadEmpresarial.tsx`
- `src/components/Finanzas/ResumenEjecutivoPanel.tsx`
- `src/pages/Finanzas/Resumen.tsx`, `Inversiones.tsx`, `App.tsx`

### Migraciones / SQL
- `supabase/migration_cash_flow_b04_1_consolidated.sql`
- `supabase/migration_roi_b05.sql`
- rollbacks + `FI_MIGRATION_RELEASE_ORDER.md`

### Pruebas
- `scripts/cash_flow_engine_test.mjs`
- `scripts/xirr_engine_test.mjs`
- `scripts/roi_capital_engine_test.mjs`
- `scripts/prestamo_cash_bridge_test.mjs`
- `scripts/fi_lite_tests_consolidated.mjs`

### Documentación
- `docs/LA-MONEDA-FINANCIAL-INTELLIGENCE-B03B04.md` … **B06**
- `docs/LA-MONEDA-FI-GUIA-PROPIETARIO.md`
- `docs/LA-MONEDA-RELEASE-CP-001.md`
- `docs/LA-MONEDA-BITACORA.md` (actualizada)

### Auditoría (no mezclar con feature commit sin criterio)
- `docs/LA-MONEDA-FINANCIAL-INTELLIGENCE-B00-B02*.md`
- `docs/audit-artifacts/*`
- `scripts/audit_fi_*.mjs`

### No versionar
- `.env`, secretos, `supabase/.temp/*`

---

## T07 — Gate de lanzamiento

| Funcionalidad | Estado | Motivo |
|---------------|--------|--------|
| Upgrade préstamos (totales tabla) | **READY** | LOANS-CP-003 @ abef4d9 |
| Cuadro ejecutivo | **READY** | Memoria; enlaces ok |
| Flujo de caja (motor) | **READY** | 15 tests |
| Apertura | **CONDITIONAL** | Migración BD |
| Conciliación PEN/USD | **CONDITIONAL** | Migración + guardado parcial documentado |
| Saldo disponible | **CONDITIONAL** | Conciliación + garantías/préstamos sin par |
| ROI | **CONDITIONAL** | Datos + terminal |
| TIR negocio | **BLOCKED** | Flujos/terminal incompletos frecuentes |
| TIR propietario | **BLOCKED** | Idem |
| Producción | **BLOCKED** | Sin UAT + migraciones |

---

## T08 — Plan de lanzamiento exacto

1. Commit agrupado FI (sin auditorías masivas en mismo commit si se prefiere split).
2. Staging: migraciones SQL → smoke checklist T05.
3. `npm run build` una vez autorizado.
4. Revisión manual rutas T04.
5. Push/deploy solo con autorización explícita.

---

## Disco

Antes gate: ~9.37 GB · Tras cambios: verificar con `(Get-PSDrive C).Free/1GB`.

---

## Declaración

**READY FOR STAGING AND FINAL RELEASE REVIEW** con bloqueos documentados. No certificación de saldo/TIR en producción.