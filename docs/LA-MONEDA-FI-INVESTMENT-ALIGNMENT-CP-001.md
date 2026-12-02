# LA-MONEDA-FI-INVESTMENT-ALIGNMENT-CP-001

**Intervención:** LA-MONEDA-FI-INVESTMENT-ALIGNMENT-01  
**Fecha:** 2026-12-02  
**Baseline producción previa:** `d2ff45b` (Vercel)  
**Preserva:** FI-CP-001…006 · LOANS-CP-003 · RELEASE-CP-001…003 · FI-INVESTMENT-SOURCE-CP-001 · contrato maestro · bitácora

---

## Antes / después (resumen)

| Indicador | Antes (prod `d2ff45b`) | Después |
|-----------|-------------------------|---------|
| «Inversión negocio» / reinversión en Rentabilidad | Σ `gastos.inversion_compra` (~S/ 1,010,359.71) mezclado con narrativa de capital de flota | **Dos métricas:** Inversiones generales (cuadro) + **Inversión con utilidad** (`inversion_compra`) |
| Cuadro ejecutivo (Resumen) | Enlace / métrica mezclada; sin separación clara histórico vs periodo | Celdas separadas; utilidad con línea de periodo; **Resultado después de inversiones** etiquetado |
| Hub Inversiones | Solo generales + rentabilidad; utilidad vía Gastos | Tarjeta **Inversión con utilidad** → `/finanzas/inversiones/utilidad` |
| ROI/TIR motores | Sin cambio de fórmulas de flujo; histórico de flota mal atribuido en UI | Flota = `inversiones_generales_vehiculo`; utilidad = histórico `inversion_compra`; CAPEX periodo no sustituye cuadro |

---

## Fórmulas y fuentes (definitivas en UI)

### A — Inversiones generales (histórico)

| Campo | Valor |
|-------|--------|
| **Tabla** | `public.inversiones_generales_vehiculo` |
| **Agregación** | `sumInversionGeneralesByMoneda` |
| **Referencia auditada** | **US$ 1,208,628.01** (sin hardcode en código) |
| **Ruta** | `/finanzas/inversiones/generales` |
| **Significado** | Costo histórico registrado de la flota (cuadro por unidad) |

### B — Inversión con utilidad (histórico)

| Campo | Valor |
|-------|--------|
| **Tabla** | `public.gastos` |
| **Clasificación** | `tipo_gasto = inversion_compra` (alias `inversion`) |
| **Agregación** | `resolveInversionCompraKpi` + `sumInversionCompraGastos` |
| **Referencia auditada** | **PEN 1,010,359.71** (144 movimientos; readonly previo) |
| **Ruta** | `/finanzas/inversiones/utilidad` |
| **Aclaración UI** | Movimientos en categoría; **origen del fondo no certificado** por fila |

### Periodo vs histórico

- **Histórico:** celdas «(hist.)» en Cuadro ejecutivo y Rentabilidad.
- **Periodo:** Σ `inversion_compra` dentro del rango del filtro Resumen (línea bajo utilidad; cascada «después de inversiones»).
- **Sin suma PEN+USD** en una sola cifra; subtítulos PEN/USD por celda cuando aplica.

### Caja / resultado (sin doble descuento)

- `inversion_compra` permanece en **flujo de inversión** (`cashFlowEngine`, `buildBusinessUnleveredFlows`).
- Capa cascada **inversiones** separada del **resultado operativo**.
- Celda **Resultado después de inversiones** = periodo cascada; nota explícita ≠ saldo de caja.

### ROI / TIR (motores conservados)

- **Inversiones generales:** solo cuadro canónico; no inyectado en XIRR como desembolso ficticio.
- **ROI sobre capital invertido:** denominador = CAPEX `inversion_compra` **del rango** (no cuadro flota).
- **TIR:** flujos existentes; estados CONDITIONAL/BLOCKED sin cambio de política.

---

## Archivos tocados

| Archivo | Rol |
|---------|-----|
| `src/utils/inversionCompraAggregate.ts` | Suma PEN/USD/count `inversion_compra` |
| `src/utils/roiCapitalIntelligence.ts` | `inversionesGeneralesHistoricas` + `inversionConUtilidad` |
| `src/utils/vehicleInversionDisplay.ts` | KPI utilidad alineado |
| `ResumenEjecutivoPanel.tsx` | Cuadro ejecutivo T02 |
| `Resumen.tsx` | Props KPI + periodo PEN |
| `RentabilidadEmpresarial.tsx` | Dos bloques métricos + enlaces |
| `Inversiones.tsx` | Hub: 3 tarjetas |
| `scripts/fi_investment_source_canon_test.mjs` | Prueba lógica canon vs CAPEX |
| `scripts/fi_lite_tests_consolidated.mjs` | Incluye suite canon |

---

## Rutas corregidas

| Tarjeta / celda | Destino |
|-----------------|--------|
| Inversiones generales | `/finanzas/inversiones/generales` |
| Inversión con utilidad | `/finanzas/inversiones/utilidad` |
| Hub Inversiones | ambas + rentabilidad |

---

## Validación T06

| # | Verificación | Resultado |
|---|--------------|-----------|
| 1 | Cuadro General Inversiones | Fuente A en UI = `sumInversionGeneralesByMoneda` |
| 2 | Inversión con utilidad | Fuente B = KPI/`sumInversionCompraGastos` |
| 3 | Navegación tarjetas | Rutas tabla anterior |
| 4 | Separación monetaria | PEN/USD en celdas; sin TC cruzado en agregados |
| 5 | Filtros temporales | Periodo utilidad acotado a `range` Resumen |
| 6 | Sin doble contabilización | Caja + cascada sin cambio de motor |
| 7 | Flujo de caja | `fi_lite_tests` caja PASS |
| 8 | ROI/XIRR | `roi_capital_engine_test` PASS |
| 9 | Préstamos | `prestamo_cash_bridge_test` + `loans_static` PASS |
| 10 | Privacidad global | `formatGlobalAmount` sin regresión en hub |

**Pruebas:** `node scripts/fi_lite_tests_consolidated.mjs` → ALL PASS (incl. `fi_investment_source_canon_test: 3 passed`).  
**Build:** `npm run build` → PASS.

---

## Limitaciones financieras pendientes

- Origen del fondo por cada `inversion_compra` sigue **manual / no certificado**.
- Vista PEN con cuadro principalmente en USD → estado **CONDITIONAL** en flota histórica.
- Valor terminal y TIR dependen de declaración del propietario y calidad de caja (B06).
- No se ejecutaron migraciones ni corrección masiva de datos históricos.

---

## Publicación (T07)

| Campo | Valor |
|-------|--------|
| **Git `origin/main`** | `989f5f364f1452edc8994eb6fdbc2ccde6abd177` |
| **Commits publicados** | `6babe52` (RELEASE-CP-003 doc) + `989f5f3` (ALIGNMENT) |
| **Vercel** | estado **success** · [deployment](https://vercel.com/monoexperiencepe-9704s-projects/la-moneda/73gtkYkiv9GARgLTqGUyRVs87r9S) |
| **Dominio** | https://la-moneda-eight.vercel.app |
| **Migraciones / datos** | Ninguna |

---

## Declaración

**READY FOR PRODUCTION** — separación de inversiones, navegación y cuadro ejecutivo alineados al contrato maestro; motores de caja y TIR intactos.