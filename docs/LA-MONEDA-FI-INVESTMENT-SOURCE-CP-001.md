# LA-MONEDA-FI-INVESTMENT-SOURCE-CP-001

**Fecha:** 2026-12-02  
**Producción baseline:** `d2ff45b` · **Corrección:** local (sin push)

---

## T01 — Origen de S/ 1,010,359.71

| Campo | Valor |
|-------|--------|
| **UI** | `RentabilidadEmpresarial.tsx` → `computeRoiCapitalSnapshot` |
| **Función** | `src/utils/roiCapitalIntelligence.ts` — bucle `gastos` + `canonicalTipoGasto === 'inversion_compra'` |
| **Tabla** | `public.gastos` |
| **Fórmula (antes)** | `Σ abs(monto)` con `tipo_gasto` `inversion_compra` (o alias `inversion`), solo moneda vista (`PEN` en vista PEN; USD excluido si fila sin moneda USD) |
| **Registros** | **144** |
| **Rango** | `since`–`hasta` por defecto `2019-01-01` … hoy |
| **Moneda** | Soles en BD (columna `moneda` no persistida en BD → app asume PEN) |
| **TC** | Ninguno en este agregado |
| **Exclusiones** | Garantía devolución, financiero, operativos |
| **Duplicados** | 18 grupos misma fecha+monto (no deduplicados en suma) |
| **Total reconstruido** | **S/ 1,010,359.71** (readonly: `scripts/audit_fi_investment_source_readonly.mjs`) |

**Desglose anual (PEN):** 2019 157,259 · 2020 410 · 2021 7,650 · 2022 15,000 · 2023 125,134 · 2024 225,833 · 2025 179,417 · 2026 299,657 (parcial).

---

## T02 — Cuadro general Inversiones

| Campo | Valor |
|-------|--------|
| **UI** | Finanzas → Inversiones (hub) + `/finanzas/inversiones/generales` |
| **Servicio** | `fetchInversionesGeneralesVehiculo` |
| **Tabla** | `public.inversiones_generales_vehiculo` |
| **Fórmula** | `sumInversionGeneralesByMoneda` — por fila `monto_total` en moneda `USD` o `PEN` |
| **Total prod** | **US$ 1,208,628.01** (101 unidades) · **PEN 0** en `monto_total` |
| **Significado** | Costo inicial / valor de inversión por vehículo (Excel VALOR DE INVERSION), **no** suma de gastos CAPEX |

**Por qué difiere:** ~1.01M PEN son **pagos** clasificados en gastos; ~1.21M USD son **capital histórico de flota** en cuadro dedicado. No son intercambiables ni misma moneda base.

---

## T03 — Uso en indicadores (antes del fix)

| Componente | Fuente inversión histórica |
|------------|----------------------------|
| `RentabilidadEmpresarial` | `inversion_compra` gastos |
| `ResumenEjecutivoPanel` | Igual vía ROI; fallback `totalInversionPen` (equiv. ref. PEN, no cuadro USD) |
| `roiCapitalIntelligence` ROI/TIR flujos | CAPEX `inversion_compra` en `buildBusinessUnleveredFlows` (correcto para caja) |
| `roiSobreCapitalInvertido` | Denominador `inversion_compra` (CAPEX), no cuadro |
| `cashFlowEngine` | `inversion_compra` desembolsos (sin cambio) |

**Inconsistencia:** requerimiento propietario = cuadro Inversiones; UI rentabilidad mostraba solo gastos PEN.

---

## T04 — Corrección mínima (local)

1. `computeRoiCapitalSnapshot` acepta `inversionHistoricaCanonica` (`sumInversionGeneralesByMoneda`).
2. Métrica **Inversión negocio** usa cuadro; aviso si vista PEN y cuadro solo USD.
3. **Reinversión** deja de duplicar CAPEX → `INSUFFICIENT_DATA`.
4. **ROI s/ capital invertido** sigue en CAPEX periodo (`ESTIMATED`), con texto explícito.
5. TIR / flujo de caja: sin cambio (siguen `inversion_compra` como desembolso).
6. `RentabilidadEmpresarial` y `ResumenEjecutivoPanel` cargan y pasan totales canónicos.

---

## T05 — Antes / después (vista USD en Rentabilidad)

| Métrica | Antes | Después |
|---------|-------|---------|
| Inversión negocio | S/ 1,010,359.71 | **US$ 1,208,628.01** (cuadro) |
| Fórmula UI | Σ gastos inversion_compra | Σ monto_total · inversiones_generales_vehiculo |
| Vista PEN sin filas PEN en cuadro | Mostraba soles CAPEX | **Condicional** + línea USD en Resumen ejecutivo |

**Pruebas:** `fi_investment_source_canon_test.mjs` (3) + build PASS + `fi_lite_tests_consolidated` ALL PASS.

**Restricciones respetadas:** sin push, sin migraciones, sin datos tocados, sin Playwright.

---

## Uso propietario

- **Capital histórico invertido:** Finanzas → **Inversiones generales** (también enlazado desde Rentabilidad/Resumen).
- **Desembolsos efectivos CAPEX:** siguen en **Gastos** (`inversion_compra`) y alimentan caja/TIR.
- No usar el total del cuadro como único denominador de ROI sin revisar naturaleza del capital.