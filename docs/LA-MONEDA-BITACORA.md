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