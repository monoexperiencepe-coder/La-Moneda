# LA-MONEDA-LOANS-CP-003 — Integración local

**Iniciativa:** LA-MONEDA-LOANS-INTEGRATION-01  
**Fecha:** 2026-12-02  
**Estado:** **INTEGRATED LOCALLY — MANUAL REVIEW AND FINAL BUILD PENDING**

## Git antes / después

| | Antes | Después |
|---|--------|---------|
| `main` | `70b7eb7` | **`abef4d9`** (producto + lock `aeed7a4` + doc CP-003) |
| Worktree loans | `7bb8ded` | `061c5e0` (+ commit doc CP-002) |
| Integración | — | **Fast-forward** `main` ← `061c5e0` |
| Ajuste lockfile | — | Commit aparte: revierte `package-lock.json` incidental |

## Estrategia

1. Commit documental aislado en `feature/loans-upgrade-01` (`061c5e0`): CP-002 + bitácora RESUME-01.
2. **Fast-forward** de `main` a `061c5e0` (sin conflicto con archivos FI sin trackear en main).
3. **Restauración** de `package-lock.json` al estado `70b7eb7` (`package.json` sin cambios).

## Commits integrados en `main`

| SHA | Mensaje |
|-----|---------|
| `0be51f4` | feat(loans): resumen bajo buscador (supersedido en contenido por 7bb8ded) |
| `7bb8ded` | fix(loans): fila de totales en tabla (TOTALS-01 vigente) |
| `061c5e0` | docs(loans): CP-002 + bitácora RESUME-01 |
| `aeed7a4` | chore: revert incidental package-lock |
| `abef4d9` | docs(loans): CP-003 e integración local en main |

## Archivos de producto incorporados

- `src/components/Finanzas/PrestamosRegistroTable.tsx`
- `src/utils/prestamosFiltro.ts`
- `src/utils/prestamosHistorialTableTotals.ts`
- `e2e/unit/prestamos-historial-totales.spec.ts`
- `docs/LA-MONEDA-BITACORA.md`, `LOANS-CP-001`, `LOANS-CP-002`

## Desarrollo financiero paralelo

**Sin interferencia:** cambios FI B03+ en `main` permanecen **sin commit** (servicios caja, migraciones, docs B00–B02). **Ningún archivo compartido** con el diff de préstamos.

## Validación esta intervención

- **Inspección estática** @ `7bb8ded` / código mergeado (sin build en CP-003).
- **Evidencia histórica @ `7bb8ded`:** build PASS; unit `prestamos-historial-totales` 4/4 PASS.

## Pendiente

1. Revisión visual manual (instrucciones en bitácora / mensaje de entrega).
2. `npm run build` + unit tests en `main` cuando el propietario autorice (sin Playwright salvo orden).
3. Push / deploy: **no autorizado**.

## Declaración

**INTEGRATED LOCALLY — MANUAL REVIEW AND FINAL BUILD PENDING**