# LA-MONEDA-LOANS-CP-002 — Resume & static gate

**Iniciativa:** LA-MONEDA-LOANS-RESUME-01  
**Baseline:** `feature/loans-upgrade-01` @ **`7bb8ded62e31730f8a261cb92f215356d9999a7e`**  
**Worktree:** `C:\LA-MONEDA-loans-upgrade`  
**Fecha:** 2026-12-02

## Dónde se interrumpió

| Fase | Estado |
|------|--------|
| Implementación TOTALS-01 | **Completa** (commit `7bb8ded`) |
| Build @ `7bb8ded` | **PASS** (2026-11-30) |
| Unit tests `prestamos-historial-totales.spec.ts` | **4/4 PASS** @ `7bb8ded` |
| FINAL GATE navegador | **No completado** — login atascado en overlay «INICIALIZANDO»; luego **DISK-RECOVERY-01/02** |
| `LA-MONEDA-LOANS-CP-002` (gate) | **No existía** antes de este checkpoint |

## Integridad T02 (2026-12-02)

| Ítem | Valor |
|------|-------|
| C: libre | **~9.6 GB** (~9 830 MB) |
| HEAD worktree | `7bb8ded` (coincide con baseline) |
| Commits vs `main` | 2: `0be51f4`, `7bb8ded` |
| `main` @ | `70b7eb7` (sin cambios de préstamos) |
| `node_modules` worktree | **Ausente** (eliminado DISK-RECOVERY-02; sin reinstalar) |
| Cambios sin commit (worktree) | Untracked: `scripts/gate_loans_totals_readonly.mjs`, `docs/audit-artifacts/` (gate disk, no producto) |

## Auditoría estática T03 (@ `7bb8ded`, sin build)

| Requisito | Verificación |
|-----------|----------------|
| Fila `tfoot` sticky al pie | `PrestamosRegistroTable.tsx` — clase `sticky bottom-0 … backdrop-blur-sm` |
| Totales según filtro/búsqueda | `filasFiltradasSinOrden` → `sumPrestamosHistorialColumnTotals` (sin ordenación; conjunto completo filtrado) |
| Columnas sumadas = valores de fila | `montoOriginal`, `calc.capitalActualEstimado`, `interesMensualActual`, `calc.totalInteresPagadoEstimado` |
| PEN / USD separados | `addMonto` por `monedaCapital` / `monedaPago`; UI `FooterMontosCelda` |
| Privacidad global | `formatGlobalAmount` en pie (misma ruta que filas / KPIs globales) |
| Sin bloque bajo buscador | `PrestamosFiltradosResumen` **eliminado**; sin imports huérfanos |
| KPIs `PrestamosPanel` | **Fuera del diff** vs `main` |
| FI / Resumen / `businessResult` | **Fuera del diff** vs `main` |

**Evidencia ejecutada previamente (mismo SHA):** `npm run build` OK; `npx playwright test --project=unit e2e/unit/prestamos-historial-totales.spec.ts` → 4 passed.

## Pendiente estricto para integrar en `main`

1. **Revisión visual manual** en Finanzas → Financiamiento → Préstamos (búsqueda ASB, filtros estado/moneda, pie de tabla).
2. **Autorización explícita** de merge/cherry-pick (no ejecutado en este CP).
3. Tras integración, en entorno con margen de disco: `npm install` (si hace falta), **build + unit tests** de regresión (sin Playwright salvo autorización).

## Declaración

**READY FOR INTEGRATION — MANUAL VISUAL REVIEW PENDING**