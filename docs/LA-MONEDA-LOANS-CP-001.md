# LA-MONEDA-LOANS-CP-001

**Iniciativa:** LA-MONEDA-LOANS-UPGRADE-01  
**Rama:** `feature/loans-upgrade-01` (worktree `C:\LA-MONEDA-loans-upgrade`)  
**Estado:** Supersedido por **LA-MONEDA-LOANS-TOTALS-01** (ver `docs/LA-MONEDA-BITACORA.md`).

## Diagnóstico inicial

| Área | Hallazgo |
|------|----------|
| Vista principal | `FinanciamientoPrestamos` → `PrestamosPanel` + `PrestamosRegistroTable` |
| Datos | `fetchPrestamosFinancierosDetalle` (`prestamos_financieros` + `prestamos_tramos`) |
| Capital pendiente | `prestamo.capitalActualEstimado` (no amortiza con pagos de interés) |
| Cuota mensual | `prestamo.interesMensualActual` (moneda de pago); periodicidad mensual documentada en dominio v3 |
| Historial pagado | `calcularPrestamoFinancieroInfo` → `totalInteresPagadoEstimado` (estimación por calendario/tramos) |
| Devoluciones capital | Tramos `retiro_capital` / `amortizacion` vía `buildTimelineFromDetalle` |
| Estados | `activo` \| `cancelado` (no hay `liquidado`; cancelado = fuera de vigencia) |
| KPIs superiores | `PrestamosPanel` mantiene totales globales solo `activo` (sin cambios) |
| Paginación en tabla | No hay; totales cubren todo el conjunto filtrado |
| Paralelo FI | Sin tocar `Resumen`, inversiones ni fórmulas globales `businessResult` |

## Fórmulas implementadas

- **Capital pendiente (filtro):** Σ `capitalActualEstimado` donde `estado === 'activo'`, agrupado por `monedaCapital`.
- **Cuotas mensuales (filtro):** Σ `interesMensualActual` donde `estado === 'activo'`, agrupado por `monedaPago`.
- **Total histórico pagado:** Σ `totalInteresPagadoEstimado` (todos los estados del filtro), por `monedaPago`.
- **Devoluciones capital (si hay):** Σ max(0, `capitalAnterior − capitalNuevo`) en movimientos retiro/amortización, por `monedaCapital`.
- **Préstamos encontrados:** conteo de filas tras `filtrarPrestamosDetalle`.

## Archivos modificados / nuevos

- `src/utils/prestamosFiltro.ts` (nuevo)
- `src/utils/prestamosFiltradosResumen.ts` (nuevo)
- `src/components/Finanzas/PrestamosFiltradosResumen.tsx` (nuevo)
- `src/components/Finanzas/PrestamosRegistroTable.tsx` (resumen + pie de tabla)
- `e2e/unit/prestamos-filtrados-resumen.spec.ts` (nuevo)
- `docs/LA-MONEDA-LOANS-CP-001.md` (este checkpoint)

## Aislamiento Git / FI

- Worktree dedicado; `main` en `c:\LA MONEDA` conserva cambios ajenos (docs/scripts FI sin tocar).
- Sin migraciones, sin push, sin merge.

## Inconsistencias / notas

- «Total histórico pagado» es **estimado** (meses × cuota por tramo), no libro de pagos contable; alineado con columna existente «Total pagado est.».
- No mezcla PEN+USD en un solo número; UI muestra buckets separados.