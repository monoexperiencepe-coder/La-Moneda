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
| HEAD final | **`aeed7a4`** |

**Checkpoint:** `docs/LA-MONEDA-LOANS-CP-003.md`.

**Evidencia histórica (pre-merge @ `7bb8ded`):** build PASS; unit préstamos 4/4 PASS. Esta intervención: sin build ni Playwright.

**Declaración:** **INTEGRATED LOCALLY — MANUAL REVIEW AND FINAL BUILD PENDING**.