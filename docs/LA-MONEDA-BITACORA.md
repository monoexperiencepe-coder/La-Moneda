# Bitácora acumulativa — La Moneda

Registro cronológico de iniciativas, correcciones de alcance y checkpoints relevantes.

---

## 2026-11-30 · LA-MONEDA-LOANS-UPGRADE-01

Resumen dinámico bajo el buscador de préstamos (alcance ampliado). **Supersedido** por LA-MONEDA-LOANS-TOTALS-01.

Checkpoint: `docs/LA-MONEDA-LOANS-CP-001.md` · commit `0be51f4`.

---

## 2026-11-30 · LA-MONEDA-LOANS-TOTALS-01 (corrección de alcance)

**Requerimiento del propietario (video):** solo una **fila de totales** al final de la tabla de historial de préstamos, con el mismo patrón que Ingresos/Gastos (`tfoot` sticky, totales del conjunto filtrado).

**Retirado del alcance anterior:**

- Bloque de indicadores bajo el buscador (`PrestamosFiltradosResumen`).
- Agregaciones de «capital pendiente vigente», devoluciones de capital, etc. (`prestamosFiltradosResumen.ts`).

**Implementación vigente:**

- `sumPrestamosHistorialColumnTotals`: suma **exactamente** lo mostrado por fila (capital orig., capital actual, cuota mensual, total pagado est.), respetando PEN/USD por separado.
- `PrestamosRegistroTable`: `tfoot` con clase `sticky bottom-0 border-t … bg-slate-100/95 backdrop-blur-sm` (como ranking Ingresos/Gastos).
- Filtros/búsqueda existentes recalculan totales sobre **todas** las filas filtradas (sin paginación en esta tabla).
- `formatGlobalAmount` conserva reglas de visibilidad global (contador).

**Sin cambios:** KPIs superiores del panel, fórmulas financieras centrales, BD, Resumen, Inversiones.

**Pruebas:** `e2e/unit/prestamos-historial-totales.spec.ts`.

**Commits:** `0be51f4` (supersedido) → **`7bb8ded`** (baseline vigente).

---

## 2026-12-02 · LA-MONEDA-LOANS-RESUME-01

Retoma tras suspensión por **DISK-RECOVERY-01/02** (sin reimplementar).

| Hallazgo | Detalle |
|----------|---------|
| Implementación | **Intacta** @ `7bb8ded` |
| Interrupción | FINAL GATE visual / script gate navegador; no merge ni deploy |
| C: (resume) | ~9.6 GB libres |
| worktree `node_modules` | Ausente; **no** reinstalado en esta intervención |
| CP loans gate | `LA-MONEDA-LOANS-CP-002.md` creado en resume (no existía antes) |

**Evidencia reusada (SHA `7bb8ded`):** build PASS; unit 4/4 PASS.  
**Declaración:** **READY FOR INTEGRATION — MANUAL VISUAL REVIEW PENDING**.

---

## 2026-11-30 · DISK-RECOVERY-01 / 02 (contexto)

Suspensión de Playwright, builds y `npm install` en worktree. Ver `C:\LA MONEDA\docs\DISK-RECOVERY-01.md` y `docs/audit-artifacts/DISK-RECOVERY-02-sqlite-audit.json` en main (no alteran código LOANS).

---

## 2026-12-02 · LA-MONEDA-LOANS-INTEGRATION-01

Integración controlada en `main` sin conflictos con FI B03+ (archivos FI siguen sin commit en main).

| Paso | Acción |
|------|--------|
| T02 | Commit doc `061c5e0` en worktree: CP-002 + bitácora RESUME-01 |
| T03 | Fast-forward `main` `70b7eb7` → `061c5e0` |
| Lockfile | Commit `aeed7a4`: revierte delta incidental `@emnapi/*` en `package-lock.json` (`package.json` sin cambios) |
| CP-003 doc | Commit `abef4d9`: `docs(loans): CP-003 integración local en main` |
| **HEAD `main` vigente** | **`abef4d9`** |

**Baseline histórico auditorías FI (B00–B02):** `70b7eb7` (referencia inmutable; no reiniciar auditorías).

**Cadena integrada en `main`:** `0be51f4` → `7bb8ded` → `061c5e0` → `aeed7a4` → `abef4d9`.

**Paralelo FI B03+B04:** cambios locales de caja/conciliación **sin commit** en `main`; **no descartados** por la integración de préstamos. Próximo checkpoint sustantivo FI: `LA-MONEDA-FI-CP-004`.

**Préstamos vs motor de caja (recordatorio):** cuotas ordinarias = intereses; capital pendiente no baja al pagar solo intereses; «total pagado est.» es estimación histórica, **no** desembolso/cobro efectivo; el motor de caja FI usa movimientos efectivos (`ingresos`/`gastos`/`aportes_accionistas`) y evita doble contabilización con el módulo Préstamos.

**Checkpoint:** `docs/LA-MONEDA-LOANS-CP-003.md`.

**Evidencia histórica (pre-merge @ `7bb8ded`):** build PASS; unit préstamos 4/4 PASS. Esta intervención: sin build ni Playwright.

**Almacenamiento (reporte HANDOFF):** ~9.7 GB libres en C:.

**Declaración:** **INTEGRATED LOCALLY — MANUAL REVIEW AND FINAL BUILD PENDING**.

---

## 2026-12-02 · LA-MONEDA-FI-CP-004A (B04.1)

Finalización local de caja: garantías en motor (recibida/devuelta, sin reclasificar 240 PEN), conciliación **PEN+USD**, SQL consolidado `migration_cash_flow_b04_1_consolidated.sql`, matriz ledger T01 y preparación ROI/TIR (B05 no implementado).

| Referencia | Valor |
|------------|--------|
| Checkpoint | `LA-MONEDA-FI-CP-004A` |
| Doc | `docs/LA-MONEDA-FINANCIAL-INTELLIGENCE-B04-1.md` |
| `main` HEAD | `abef4d9` (sin commit B04.1) |
| Pruebas | `cash_flow_engine_test.mjs` 15/15 |
| Próximo sustantivo | **FI-CP-005** solo con B05 autorizado |

---

## 2026-12-02 · LA-MONEDA-FI-CP-005 (B05)

ROI/TIR empresarial: `xirrEngine.ts`, `roiCapitalIntelligence.ts`, vista `/finanzas/rentabilidad`, migración opcional valor terminal. TIR proyectada no implementada. Pruebas: xirr 6, roi 4, caja 15.

| `main` HEAD | `abef4d9` (sin commit B05) |
| Doc | `docs/LA-MONEDA-FINANCIAL-INTELLIGENCE-B05.md` |

---

## 2026-12-02 · LA-MONEDA-FI-CP-006 (B06)

Cuadro ejecutivo en Resumen, confiabilidad caja (`cashReliability.ts`), conciliación PEN/USD parcial explícita, paquete SQL y guía propietario.

| Doc | `docs/LA-MONEDA-FINANCIAL-INTELLIGENCE-B06.md` |
| Pruebas | `fi_lite_tests_consolidated.mjs` |
| Declaración | **READY FOR STAGING AND FINAL RELEASE REVIEW** |

---

## 2026-12-02 · LA-MONEDA-RELEASE-CP-001 (FINAL GATE)

Puente `prestamoCashBridge.ts` (tramos ↔ ingresos/gastos, sin doble conteo). Pruebas 29/29. Doc release + gate T07.

| Doc | `docs/LA-MONEDA-RELEASE-CP-001.md` |

---

## 2026-12-02 · LA-MONEDA-RELEASE-CP-002 (FINAL BUILD)

Endurecimiento puente (ambigüedad, uso único ledger, garantías). Build PASS; pruebas consolidadas 31/31. Tres commits locales FI sin push. `.env` → ref prod conocido — sin datos de prueba.

| Doc | `docs/LA-MONEDA-RELEASE-CP-002.md` |
| Declaración | **READY FOR DATABASE MIGRATION AND MANUAL UAT** |

---

## 2026-12-02 · LA-MONEDA-RELEASE-CP-003 (PRODUCTION)

Autorización PRODUCTION-RELEASE-01: push `d2ff45b` a `origin/main`, Vercel deployment **8238339270** success. Esquema FI Supabase ya presente (0 filas config). Sin datos de prueba. Dominio https://la-moneda-eight.vercel.app .

| Doc | `docs/LA-MONEDA-RELEASE-CP-003.md` |
| Técnico | **PRODUCTION DEPLOYED** |
| Financiero | Certificación / UAT manual **pendiente propietario** |

---

## 2026-12-02 · LA-MONEDA-FI-INVESTMENT-SOURCE-01

Rentabilidad mostraba S/ 1,010,359.71 (144× `gastos.inversion_compra`) vs cuadro **US$ 1,208,628** (`inversiones_generales_vehiculo`). Corrección: métrica histórica alinea con `sumInversionGeneralesByMoneda`; CAPEX sigue en caja/TIR.

| Doc | `docs/LA-MONEDA-FI-INVESTMENT-SOURCE-CP-001.md` |
| Estado | Local — **sin push** |

---

## 2026-12-02 · FINANCIAL BUSINESS CONTRACT EXPORT-01

Contrato financiero maestro (Parte A propietario + Parte B técnica). Solo lectura; reutiliza checkpoints y auditorías previas. Sin cambios de código.

| Doc | `docs/LA-MONEDA-CONTRATO-FINANCIERO-MAESTRO.md` |

---

## 2026-12-02 · REINVESTMENT-SOURCE-VERIFICATION-01

«Inversiones del negocio» = ruta `/finanzas/inversiones/utilidad` (`InversionesUtilidad` + `gastos.inversion_compra`). S/ 1,010,359.71 = Σ CAPEX clasificado; no prueba origen utilidades. Resumen prod enlaza a hub Inversiones; destino correcto reinversión = `utilidad`. Contrato maestro ampliado (B.7–B.8). Sin cambios de código.

| Ref | `docs/LA-MONEDA-CONTRATO-FINANCIERO-MAESTRO.md` § A.0.1 |

---

## 2026-12-02 · LA-MONEDA-FI-INVESTMENT-ALIGNMENT-01

Separación definitiva **Inversiones generales** (cuadro USD ~1.21M audit) vs **Inversión con utilidad** (`inversion_compra` PEN ~1.01M). Cuadro ejecutivo, Rentabilidad, hub Inversiones y ROI snapshot; motores caja/XIRR sin migraciones.

| Doc | `docs/LA-MONEDA-FI-INVESTMENT-ALIGNMENT-CP-001.md` |
| Pruebas | `fi_lite_tests_consolidated` ALL PASS · build PASS |
| Publicación | `989f5f3` en `main` · Vercel deployment success (`73gtkYkiv9GARgLTqGUyRVs87r9S`) |