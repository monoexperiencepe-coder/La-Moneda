# LA-MONEDA — Contrato financiero maestro

**Intervenciones:** EXPORT-01 · REINVESTMENT-SOURCE-VERIFICATION-01 · FI-INVESTMENT-ALIGNMENT-01  
**Fecha:** 2026-12-02 (última ampliación: alineación inversiones T01–T04)  
**Alcance:** Parte B actualizada con implementación ALIGNMENT; Parte A sin reclasificar datos  
**Producción referencia:** ver checkpoint **FI-INVESTMENT-ALIGNMENT-CP-001** (post-`d2ff45b`)  
**Evidencias reutilizadas:** checkpoints B00–B06, RELEASE-CP-001…003, FI-INVESTMENT-SOURCE-CP-001, FI-INVESTMENT-ALIGNMENT-CP-001, guía propietario FI  

Este documento explica **cómo el sistema trata hoy el dinero de La Moneda**. No sustituye asesoría contable ni fiscal.

---

# PARTE A — Versión para el propietario (lenguaje empresarial)

## A.0 Cómo leer este contrato

- **Regla vigente en producción:** lo publicado en https://la-moneda-eight.vercel.app (commit en **FI-INVESTMENT-ALIGNMENT-CP-001**).
- **Separación obligatoria (desde ALIGNMENT-01):** **Inversiones generales** = cuadro `inversiones_generales_vehiculo`; **Inversión con utilidad** = `gastos.inversion_compra`. No intercambiar ni sumar PEN+USD en un solo total ejecutivo.
- **Propuesta / no implementado:** matriz explícita de “reinversión de utilidades” por adquisición; origen automático del fondo de cada compra; TIR certificada sin valor terminal declarado.

### A.0.1 Dónde está «Inversiones del negocio» (reinversión con utilidades)

El sistema **no usa** el texto exacto «Inversiones del negocio» en pantalla. El módulo que el propietario describe corresponde a:

| Lo que ve el propietario (negocio) | Nombre en la app | Ruta |
|------------------------------------|------------------|------|
| Compras de vehículos/activos pagadas con utilidades | **Inversión con utilidad** | `/finanzas/inversiones/utilidad` |
| Acceso alternativo | Parrilla **Gastos** → tarjeta «Inversión con utilidad» → «Abrir en Inversiones» | misma ruta |

- **Componente:** `InversionesUtilidad.tsx` → incrusta `Gastos` con `mode="inversiones"` (solo registros `tipo_gasto = inversion_compra`).
- **Tabla:** `public.gastos`.
- **Campo de clasificación:** `tipo_gasto = 'inversion_compra'` (alias legado `inversion`).
- **Subtipos:** `subtipo_gasto` (adquisición vehículo, terreno, equipamiento, etc.) — describe *qué* se compró, **no** si el fondo fue utilidad, préstamo o aporte.
- **Total acumulado (prod, readonly):** **S/ 1,010,359.71** · **144** movimientos (audit FI-INVESTMENT / B01).
- **Fórmula KPI:** `resolveInversionCompraKpi` → RPC `get_gastos_financial_summary` bucket `total_inversion_compra` / `count_inversion_compra`, o suma local si no hay RPC.
- **Moneda:** agregado en **PEN** en práctica (BD sin `gastos.moneda` consistente).
- **Periodo:** histórico completo en BD; Rentabilidad filtra por fechas del rango.

**¿Son exactamente «utilidades reinvertidas»?** **No se puede certificar solo con el sistema.** El catálogo nombra la categoría *Inversión con utilidad* porque **usted** registra ahí las compras financiadas con resultado del negocio, pero el motor **no valida** que el saldo previo de utilidades cubra el gasto. Los **1,010,359.71** incluyen **todos** los `inversion_compra`, entre ellos:

- compras con y sin vehículo asignado (80 filas sin unidad, ~751k PEN — revisión B01);
- posibles solapes con otras etiquetas históricas («COMPRA ACTIVO» en Fact — REVIEW B01);
- movimientos que podrían haberse pagado con préstamo o aporte si no hay control manual.

**Conclusión con evidencia:** es la **fuente operativa** donde usted registra reinversiones; **no** es un ledger que pruebe el origen del fondo fila a fila.

**Hub Finanzas → Inversiones** (`/finanzas/inversiones`): tres accesos — **Inversiones generales**, **Inversión con utilidad**, **Rentabilidad empresarial** (sin duplicar registro de datos).

---

## A.1 Inversiones — qué es cada número y de dónde sale

### Cuadro General de Inversiones (fuente principal de capital histórico de flota)

- **Dónde:** Finanzas → **Inversiones** → tarjeta con totales → **Inversiones generales** (`/finanzas/inversiones/generales`).
- **Qué es:** el costo de inversión inicial de cada vehículo (equivalente a la hoja *Valor de inversión* del Excel histórico): compra, GNV, notarial, seguro, GPS, etc., consolidado en **`monto_total` por unidad**.
- **Monedas:** cada fila tiene moneda **PEN** o **USD**. El total del hub suma **por separado** (no convierte automáticamente).
- **Ejemplo de lectura (dato auditado en producción, solo lectura):** ~**US$ 1,208,628** en 101 unidades; **S/ 0** en el mismo agregado si todas las filas están en USD.
- **Periodo:** es **histórico acumulado** por vehículo, no filtrado por el mes del Resumen.

### Gastos `inversion_compra` (inversión con utilidad en Gastos)

- **Dónde:** Finanzas → **Gastos** (categoría *Inversión con utilidad* / `inversion_compra`).
- **Qué es:** **pagos efectivos** (o registrados como gasto) por compras, mejoras, equipamiento, etc.
- **No es lo mismo** que el cuadro de inversiones generales: aquí suman **desembolsos**; allí suman **capital inicial de flota**.
- **Ejemplo (producción, readonly):** ~**S/ 1,010,359.71** en **144** registros desde 2019 (soles; la base no guarda moneda por gasto en todos los casos).
- **Importante:** el sistema **no asume** que cada `inversion_compra` sea “reinversión de utilidades”. Puede ser caja operativa, préstamo recibido (si antes hubo ingreso), aporte de socio, etc. **Solo usted** sabe el origen; el registro dice *qué salió de caja*, no *con qué fondo se financió*.

### Aportes de propietarios

- **Dónde:** Finanzas → **Financiamiento → Aportes** (`/finanzas/financiamiento/aportes`).
- **Qué es:** entradas o salidas de capital de accionistas (aportes y retiros).
- **Impacto:** en **caja** entran al flujo de financiación; en **rentabilidad** alimentan capital aportado, retiros y TIR del propietario.

### Préstamos y adquisiciones financiadas

- **Módulo préstamos:** capital original, capital pendiente, cuota de intereses **estimada** (referencia del módulo, no certifica pagos).
- **Efectivo real del préstamo:** debe aparecer como **Ingreso** (desembolso) y devoluciones de capital como **Gasto financiero**, para que **Caja** concilie (puente préstamos ↔ ledger).
- **Compra financiada con utilidades del negocio:** en el sistema aparece como **gasto `inversion_compra`** (salida de caja). **No hay etiqueta automática** “pagado con utilidades”. El resultado del periodo (ingresos − gastos) explica utilidad contable del módulo, pero **no enlaza** fila a fila con cada compra.

### ¿Puede el sistema demostrar el origen del fondo de cada adquisición?

**Hoy, de forma automática: no.** Demuestra:
- cuánto costó la flota en el cuadro (`inversiones_generales_vehiculo`);
- cuánto se pagó por compras en gastos (`inversion_compra`);
- si hubo ingreso de préstamo o aporte en fechas cercanas (requiere revisión manual).

**Pendiente de diseño (no implementado):** trazabilidad “fondo → adquisición” por unidad.

### Tabla resumen de diferencias (inversiones)

| Concepto | Dónde se ve | Qué mide | Moneda típica | ¿Es caja? |
|--------|-------------|----------|---------------|-----------|
| Cuadro inversiones generales | Inversiones generales | Capital histórico por vehículo | USD en prod auditado | No |
| Gastos inversion_compra | Gastos | Desembolsos CAPEX | PEN en prod auditado | Sí (al salir) |
| Aportes | Financiamiento → Aportes | Capital socios | PEN/USD | Sí (entrada/salida) |
| Préstamos (módulo) | Financiamiento → Préstamos | Compromiso y estimaciones | PEN/USD | Solo si hay par en Ingresos/Gastos |
| Reinversión de utilidades | — | No hay serie propia | — | **No implementado** |

---

## A.2 Ingresos y gastos — categorías y efecto

### Ingresos

- Registro en **Ingresos**; tipos según catálogo (operativos, extraordinarios, garantías, etc.).
- **Moneda:** PEN y USD; los USD pueden llevar tipo de cambio y monto PEN equivalente (`ingresoMontoPEN` para resultados en soles).

### Gastos — categorías financieras principales (`tipo_gasto`)

| Categoría | Uso empresarial | Afecta resultado (Resumen) | Afecta caja |
|-----------|-----------------|----------------------------|-------------|
| Operativo por vehículo | Taller, combustible, SOAT de unidad | Resta en cascada “operativos” | Pago operativo |
| Operativo flota general | Gasto de flota sin unidad fija | Operativos / globales | Pago operativo |
| Administrativo | SUNAT, oficina, servicios empresa | Capa “negocio” | Otros pagos |
| Planilla | Sueldos, gratificaciones | Capa “negocio” | Otros pagos |
| Representación interna | Socios, reuniones | Capa “negocio” | Otros pagos |
| Financiero (préstamo) | Intereses, comisiones, devolución capital | Capa “financieros” + caja financiación | Financiación |
| Inversion_compra | Compras y CAPEX | Capa “inversiones” | Flujo inversión (salida) |
| Globales / varios / pendiente | Sin clasificar o mixto | Negocio o pendientes | Otros pagos |

### Garantías

- **Ingreso de garantía:** aumenta caja; el motor marca que **no es utilidad operativa** hasta clasificar/devolver.
- **Devolución de garantía (gasto):** sale de caja; tratamiento especial en motor de caja.

### Retiros

- Vía **aportes** con tipo retiro (negativo): afectan financiación y TIR del propietario.

**Subcategorías:** además existe **subtipo_gasto** (taller, adquisición vehículo, etc.) para detalle y reportes; la cascada del Resumen agrupa por `tipo_gasto` canónico.

---

## A.3 Cuadro de Resumen y Cuadro Ejecutivo

### Periodo del Resumen

Usted elige mes, año, rango o “todo”. Los KPIs superiores y la cascada usan **ingresos y gastos de ese periodo** (soles para resultado salvo avisos de USD sin TC).

### Fórmulas del negocio (cascada) — en palabras

Partiendo de **ingresos del periodo** (en PEN, vía `ingresoMontoPEN`):

1. **Resultado operativo** = Ingresos − (gastos operativos de vehículo + operativos de flota general).
2. **Resultado del negocio** = Resultado operativo − (administración, planilla, representación, otros, globales).
3. **Después de gastos financieros** = Resultado del negocio − gastos financieros (préstamos, intereses).
4. **Después de inversiones** = lo anterior − `inversion_compra` del periodo.
5. **Resultado neto (período)** = Ingresos − **todos** los gastos del periodo (incluye pendientes de clasificación).

**Ejemplo:** Si en el mes ingresaron S/ 100,000 y gastos operativos fueron S/ 60,000, el resultado operativo muestra S/ 40,000 antes de planilla, préstamos e inversiones.

### Cuadro Ejecutivo (panel nuevo en Resumen)

Tarjetas con enlace al detalle (verificar en app):

| Tarjeta | Significado breve | Enlace | Fuente |
|---------|-------------------|--------|--------|
| Capital aportado (hist.) | Suma de aportes netos históricos | `/finanzas/financiamiento/aportes` | `aportes_accionistas` |
| Inversiones generales (hist.) | Capital histórico cuadro flota | `/finanzas/inversiones/generales` | `inversiones_generales_vehiculo` |
| Inversión con utilidad (hist.) | Σ `inversion_compra` (origen fondo no certificado) | `/finanzas/inversiones/utilidad` | `gastos` |
| Resultado después de inversiones | Cascada periodo (≠ caja) | `/finanzas/inversiones/utilidad` | `businessResult` capa inversiones |
| Ingresos (periodo) | Total ingresos del filtro de fechas | `/finanzas/ingresos` | `ingresos` |
| Resultado operativo / negocio / post financieros | Cascada del periodo | `/finanzas/resumen` o `/finanzas/gastos` | `businessResult.buildCascadaFinanciera` |
| Saldo esperado caja | Apertura + movimientos del periodo | `/finanzas/caja` | `cashFlowEngine` |
| Último conciliado / diferencia | Cierre manual PEN (y USD si hay) | `/finanzas/caja` | `cash_reconciliations` |
| Dinero disponible | Sugerencia tras garantías y bloqueos | `/finanzas/caja` | `suggestedDisponibleLibre` + confiabilidad |
| Capital préstamos vigente | Capital pendiente estimado (activos) | `/finanzas/financiamiento/prestamos` | Módulo préstamos |
| Cuota intereses (ref.) | Referencia mensual módulo | `/finanzas/prestamos` (redirige a financiamiento) | Estimación, no pago real |
| ROI / TIR negocio / propietario | Rentabilidad | `/finanzas/rentabilidad` | `roiCapitalIntelligence` |

Estados en tarjetas: **OK, Estimado, Condicional, Sin datos, Bloqueado** — no ocultan incertidumbre.

---

## A.4 Préstamos

| Concepto | Qué muestra el sistema | Certificación |
|----------|------------------------|---------------|
| Capital recibido | Tramos en módulo + opcional ingreso en ledger | Caja certifica solo con ingreso emparejado |
| Capital pendiente | Estimación por tramos y amortizaciones del módulo | Condicional |
| Intereses mensuales | Campo cuota / interés mensual del préstamo | Referencia |
| Intereses pagados | Gastos `financiero` en ledger (si registró) | Efectivo |
| Total histórico estimado | “Total pagado est.” en tabla (intereses estimados) | No es histórico bancario |
| Devoluciones de capital | Gastos financieros + tramos en módulo | Puente valida par |
| Fila de totales (TOTALS-01) | Suma de filas visibles filtradas al pie de tabla | Operativo |

**Vinculación con caja:** ver guía propietario — ingreso al recibir, gasto financiero al devolver capital; avisos si falta par o hay ambigüedad.

---

## A.5 Flujo de caja — idea general

Por moneda **PEN** y **USD** por separado (sin mezclar):

1. **Saldo inicial:** apertura declarada en Caja (fecha y montos). Si no hay apertura, el saldo esperado queda **bloqueado** (no inventa cero).
2. **Entradas operativas** + **extraordinarias** − **pagos operativos** − **otros pagos**.
3. **Garantías** recibidas/devueltas: ajustan caja; pueden impedir certificar “disponible”.
4. **Flujo inversión:** salidas por `inversion_compra`.
5. **Flujo financiación:** salidas financieras + entradas/salidas de aportes y (vía gastos/ingresos) préstamos.
6. **Saldo esperado** = saldo inicial + variación neta del periodo.
7. **Conciliación:** usted declara saldo real; el sistema guarda diferencia sin alterar movimientos viejos.
8. **Disponible sugerido:** saldo esperado menos garantías aún retenidas (no reemplaza reservas que usted declare en conciliación).

**Adquisición pagada con utilidades:** se registra como **gasto de inversión** (sale caja). Las utilidades acumuladas **no se restan automáticamente** de un “fondo de utilidades”; el negocio solo ve menos caja y menos resultado si esos gastos están en el periodo.

---

## A.6 Rentabilidad (ROI / TIR)

- **Capital aportado:** aportes externos en el rango de fechas.
- **Inversiones generales (histórica):** cuadro `inversiones_generales_vehiculo`; **Inversión con utilidad:** histórico `inversion_compra` (ALIGNMENT-01).
- **ROI sobre capital aportado:** relación simplificada con valor terminal declarado o proxy operativo — **condicional** sin valor terminal.
- **ROI sobre capital invertido:** usa **desembolsos `inversion_compra` del periodo** en denominador (no el cuadro de flota) — **estimado**.
- **TIR negocio:** flujos mensuales operativos + salidas por inversiones + valor terminal opcional; **excluye** gastos financieros de préstamo en flujo desapalancado.
- **TIR propietario:** aportes, retiros, valor terminal declarado.
- **Valor terminal:** usted lo guarda en Rentabilidad; **no es avalúo de mercado**.

**Limitaciones:** sin valor terminal, sin apertura de caja, préstamos sin par en ledger, garantías sin clasificar → indicadores **condicionales o no calculables**.

---

## A.7 Matriz financiera integral (resumen)

Leyenda: **●** impacto directo · **○** indirecto/condicional · **—** no impacta esa columna con reglas actuales

| Tipo de movimiento | Ingresos resultado | Gastos OPEX | Resultado financiero | Utilidad periodo | Efectivo | Activo cuadro inv. | Pasivo préstamos | Patrimonio | ROI/TIR |
|--------------------|-------------------|-------------|----------------------|------------------|----------|--------------------|------------------|------------|---------|
| Ingreso operativo | ● | — | — | ● | ● entrada | — | — | ● | ○ flujo TIR |
| Ingreso extraordinario | ● | — | — | ● | ● | — | — | ● | ● TIR |
| Ingreso préstamo (desembolso) | ○ | — | — | ○ | ● | — | ○ deuda módulo | ● | ○ |
| Gasto operativo | — | ● | — | ● | ● salida | — | — | ● | ○ |
| Gasto financiero (interés) | — | — | ● | ● | ● | — | ○ | ● | ○ |
| Gasto financiero (capital) | — | — | ● | ● | ● | — | ● módulo | ● | ○ |
| inversion_compra | — | — | ● capa inv. | ● | ● salida inv. | ○ no actualiza cuadro auto | — | ● | ● flujo TIR |
| Cuadro inv. general (carga manual) | — | — | — | — | — | ● | — | ● | ● histórico |
| Aporte socio | — | — | — | — | ● fin. | — | — | ● | ● TIR prop. |
| Retiro socio | — | — | — | — | ● salida | — | — | ● | ● |
| Garantía recibida | ○ | — | — | ○ | ● | — | — | ○ | ○ |
| Tramo préstamo (solo módulo) | — | — | — | — | ○ sin ledger | — | ● estimado | ○ | ○ |

---

# PARTE B — Anexo técnico (implementación vigente)

## B.0 Referencias de código y datos

| Dominio | Archivos / tablas clave |
|---------|-------------------------|
| Resultado y cascada | `src/utils/businessResult.ts`, `buildCascadaFinanciera`, `calculateBusinessResult` |
| Resumen UI | `src/pages/Finanzas/Resumen.tsx` |
| Cuadro ejecutivo | `src/components/Finanzas/ResumenEjecutivoPanel.tsx` |
| Caja | `src/utils/cashFlowEngine.ts`, `src/utils/cashReliability.ts`, `src/pages/Finanzas/Caja.tsx` |
| Préstamos ↔ caja | `src/utils/prestamoCashBridge.ts` |
| Inversiones cuadro | `inversiones_generales_vehiculo`, `inversionesGeneralesVehiculoService.ts`, `sumInversionGeneralesByMoneda` |
| CAPEX gastos | `gastos.tipo_gasto = 'inversion_compra'` |
| ROI/TIR | `src/utils/roiCapitalIntelligence.ts`, `src/utils/xirrEngine.ts` |
| Aportes | `aportes_accionistas`, `aportesAccionistasService.ts` |
| Préstamos | `prestamos_financieros`, `prestamos_tramos`, `prestamosHistorialTableTotals.ts` |

## B.1 Inversiones — fórmulas exactas

### Cuadro (`sumInversionGeneralesByMoneda`)

```
usdSum = Σ row.montoTotal donde row.moneda === 'USD'
penSum = Σ row.montoTotal donde row.moneda !== 'USD'
```

`monto_total` desde `computeInversionMontoTotal` (suma desglose USD o fallback).

### CAPEX gastos (caja y ROI denominador)

```
capex = Σ abs(g.monto) | canonicalTipoGasto(g) === 'inversion_compra'
        ∧ fecha ∈ [since, until] ∧ moneda vista
```

### Inversión histórica en ROI (post FI-INVESTMENT-SOURCE-01, local)

```
inversionNegocioAcumulada = canon.penSum | canon.usdSum según currency
Si currency=PEN y penSum=0 y usdSum>0 → status CONDITIONAL
Fallback sin canon: capex (ESTIMATED)
```

**Producción `d2ff45b`:** aún `inversionNegocioAcumulada = capex` solo.

## B.2 Cascada — fórmulas exactas (`buildCascadaFinanciera`)

```
totalIngresos = Σ ingresoMontoPEN(ingresos periodo)
totalGastos   = Σ gastos.monto periodo
resultado     = totalIngresos - totalGastos

resultadoOperativo      = totalIngresos - (operativo_vehiculo + operativo_flota_general)
resultadoNegocio        = resultadoOperativo - (admin + planilla + representacion + otros + globales)
resultadoPostFinanciero = resultadoNegocio - financiero_prestamo
resultadoPostInversion  = resultadoPostFinanciero - inversion_compra
```

Grupos: `CASCADA_GROUPS` en `businessResult.ts`.

## B.3 Caja — fórmulas exactas (`computeCashFlowStatement`)

Por moneda `M`:

```
variacionNeta =
  cobrosOperativos - pagosOperativos
  + cobrosExtraordinarios - otrosPagosEfectivos
  + (garantiasRecibidas - garantiasDevueltas)
  + flujoNetoInversion      // − inversion_compra
  + flujoNetoFinanciacion   // − financiero_prestamo + aportes netos

saldoFinalEsperado = openingBalance + variacionNeta
```

```
suggestedDisponibleLibre = saldoFinalEsperado - max(0, garantiasRecibidas - garantiasDevueltas)
```

Conciliación (`cash_reconciliations`):

```
difference = declared_balance - expected_balance  // generated column
available_balance = declared - reserves - restricted
```

## B.4 Préstamos — totales tabla

`sumPrestamosHistorialColumnTotals`: por fila filtrada suma columnas visibles (capital original, capital actual estimado, cuota mensual, total pagado est. intereses) separando PEN/USD.

Puente (`prestamoCashBridge`): tramos capital ↔ ingreso (desembolso) / gasto financiero (devolución); un movimiento ledger no puede servir dos tramos; ambigüedad no certifica.

## B.5 ROI / TIR — fórmulas

| Indicador | Fórmula implementada |
|-----------|---------------------|
| `roiSobreCapitalAportado` | `(terminal + retiros - aportes) / aportes` o proxy con `opAcum` |
| `roiSobreCapitalInvertido` | `opAcum / capexDesembolsadoAcum` (no cuadro flota) |
| TIR negocio | XIRR(`buildBusinessUnleveredFlows` + terminal opcional) |
| TIR propietario | XIRR(`buildOwnerEquityFlows`) |

`buildBusinessUnleveredFlows`: + ingresos op/extra; − gastos op mensuales; − inversion_compra puntuales; **omit** `financiero_prestamo`.

## B.6 Enlaces Cuadro Ejecutivo (código actual)

| `href` en `ResumenEjecutivoPanel` |
|-----------------------------------|
| `/finanzas/financiamiento/aportes` |
| `/finanzas/inversiones/generales` |
| `/finanzas/ingresos` |
| `/finanzas/resumen` |
| `/finanzas/gastos` |
| `/finanzas/caja` |
| `/finanzas/financiamiento/prestamos` |
| `/finanzas/prestamos` → redirección compatibilidad |
| `/finanzas/rentabilidad` |

## B.7 Navegación «Inversión negocio» en Resumen (REINVESTMENT-SOURCE-VERIFICATION-01)

| Versión | `href` de la tarjeta «Inversión negocio» | Destino real | ¿Coincide con reinversión utilidades? |
|---------|----------------------------------------|--------------|--------------------------------------|
| **Producción `d2ff45b`** | `/finanzas/inversiones` | Hub Inversiones (2 tarjetas, sin utilidad) | **No** |
| **Post FI-INVESTMENT-ALIGNMENT** | `/finanzas/inversiones/generales` y `/finanzas/inversiones/utilidad` | Cuadro flota + listado utilidad | **Utilidad: sí**; generales: capital histórico |

**Implementado (ALIGNMENT-01):** Cuadro Ejecutivo y Rentabilidad con dos indicadores; hub `Inversiones.tsx` con tarjeta **Inversión con utilidad**.

---

## B.8 Contrato financiero propuesto (siete conceptos)

| # | Concepto | Fuente automática hoy | Fórmula / tabla | ¿Certifica origen del fondo? |
|---|----------|----------------------|-----------------|------------------------------|
| 1 | Inversión histórica de flota | **Sí** | `Σ monto_total` · `inversiones_generales_vehiculo` (`sumInversionGeneralesByMoneda`) | No (ficha compra) |
| 2 | Capital externo aportado | **Sí** | `Σ aporteMontoNeto` · `aportes_accionistas` | Sí como movimiento de capital |
| 3 | Inversión con utilidades (negocio) | **Parcial** | `Σ monto` · `gastos` where `inversion_compra` | **No** — solo clasificación manual |
| 4 | Financiamiento externo | **Parcial** | Módulo `prestamos_*` + gastos `financiero_prestamo` + ingresos desembolso | Caja si hay par ledger |
| 5 | Desembolsos adquisición activos | **Sí** | Igual fila (3) para caja; `cashFlowEngine.flujoNetoInversion` | Efectivo, no origen |
| 6 | Resultado del negocio | **Sí** | Cascada `resultadoNegocio` / `resultado` periodo (`businessResult`) | Contable periodo, no caja |
| 7 | Efectivo disponible tras reinversiones | **Condicional** | `suggestedDisponibleLibre` + conciliación + bloqueos | Requiere apertura y cierre |

**Cambios mínimos de producto (propuesta):** campo opcional `origen_fondo` en gastos `inversion_compra`; segunda métrica en Rentabilidad enlazada a `utilidad`; no usar un solo número para flota y reinversión.

---

## B.9 Reglas vs propuestas

| Tema | Pre-ALIGNMENT (`d2ff45b`) | Post ALIGNMENT-CP-001 | Propuesta / pendiente |
|------|---------------------------|------------------------|----------------------|
| Fuente inversión histórica Rentabilidad | Solo gastos `inversion_compra` | Cuadro + utilidad separados | Matriz reinversión utilidades |
| Origen fondos por compra | No automático | No automático | Trazabilidad explícita |
| Conciliación / apertura BD | Tablas migradas; filas pueden estar vacías | — | Configuración propietario |
| Valor terminal | Tabla migrada | — | Declaración manual |
| TIR certificada | Condicional | Condicional | Auditoría fondos |

## B.10 Scripts de evidencia (solo lectura, reutilizables)

- `scripts/audit_fi_investment_source_readonly.mjs` — concilia 1.01M PEN vs 1.21M USD.
- `scripts/fi_prod_ledger_counts_readonly.mjs` — conteos ledger prod.
- `scripts/fi_lite_tests_consolidated.mjs` — regresión motores (no ejecutado en EXPORT-01 por instrucción).

---

## Bitácora y checkpoints preservados

Sin modificar checkpoints anteriores. Esta exportación añade:

- **FINANCIAL BUSINESS CONTRACT EXPORT-01** → este documento (`docs/LA-MONEDA-CONTRATO-FINANCIERO-MAESTRO.md`).
- **REINVESTMENT-SOURCE-VERIFICATION-01** → secciones A.0.1, B.7, B.8.

Checkpoints relacionados: FI B00–B06, RELEASE-CP-001…003, FI-INVESTMENT-SOURCE-CP-001, guías en `docs/LA-MONEDA-FI-GUIA-PROPIETARIO.md`.

---

*Documento generado para revisión del propietario. Cualquier cambio funcional futuro debe actualizar este contrato y el checkpoint correspondiente.*