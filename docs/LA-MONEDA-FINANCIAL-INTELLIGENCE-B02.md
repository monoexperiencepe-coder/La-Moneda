# LA-MONEDA-FINANCIAL-INTELLIGENCE-01 — Fase B02

**Checkpoint:** `LA-MONEDA-FI-CP-003`  
**Fecha:** 2025-11-30  
**Alcance:** Investigación focalizada, simulación y preparación — **sin cambios en producción**.

### Continuidad

Preserva B00 (CP-001), B01 (CP-002), addendums y definiciones del propietario. Fuentes:  
[B00](LA-MONEDA-FINANCIAL-INTELLIGENCE-B00.md) · [B01](LA-MONEDA-FINANCIAL-INTELLIGENCE-B01.md) · [CP-002 findings](audit-artifacts/LA-MONEDA-FI-CP-002-findings-summary.json).

**Git (inicio B02):** `main` @ `70b7eb7`. Worktree paralelo `C:/LA-MONEDA-loans-upgrade` → `feature/loans-upgrade-01` (LA-MONEDA-LOANS-UPGRADE-01). **Sin cambios** en módulo préstamos ni en ese worktree.

**Evidencia B02:**  
[LA-MONEDA-FI-CP-003-b02-investigation.json](audit-artifacts/LA-MONEDA-FI-CP-003-b02-investigation.json) · [LA-MONEDA-FI-CP-003-duplicate-matrix.json](audit-artifacts/LA-MONEDA-FI-CP-003-duplicate-matrix.json) · `scripts/audit_fi_b02_investigate_readonly.mjs`

---

## Resumen ejecutivo

| Hallazgo B01 | Veredicto B02 | Impacto si se corrige (simulado) |
|--------------|---------------|----------------------------------|
| Duplicados heurísticos (1 552 filas) | **Mayoría importación repetida**; excedente demostrable **~426 035 PEN** (CONFIRMED) | Resultado neto **533 833 → 959 868 PEN** *solo si* se eliminan duplicados confirmados sin errores |
| 104 `operativo_vehiculo` sin unidad | **Clasificación**, no necesariamente error | **~28 297 PEN**; reclasificar a `operativo_flota_general` suele ser más seguro que forzar `vehicle_id` |
| 80 `inversion_compra` sin unidad | **Mayormente compra flota / reinversión válida** | **~751 794 PEN**; vincular unidad solo donde haya evidencia (fechas alta vehículo) |
| 7 COMPRA ACTIVO fuera canon | **Terrenos mal bucket** (representación / otros) | **3 805 PEN**; reclasificación de capa, no de neto |
| Ingreso GARANTÍAS | **Ejecución / pérdida parcial conductor** | **240 PEN**; sacar de ingreso operativo |

**No se ejecutó ninguna corrección.** La subida de neto por duplicados es **hipótesis de simulación** sujeta a muestreo manual (especialmente planilla y financiero).

---

## B02.1 — Duplicados potenciales

### Metodología

- Clave de agrupación (igual que B01): `fecha | monto | vehicle_id | tipo canónico | motivo normalizado`.
- **507 grupos**, **1 552 filas**, importe bruto en grupos **648 670 PEN**.
- Clasificación por grupo: `CONFIRMED_DUPLICATE` | `LIKELY_DUPLICATE` | `LEGITIMATE_RECURRING` | `INSUFFICIENT_EVIDENCE`.
- **CONFIRMED:** mismo día operativo, mismo motivo, ≥2 filas (típico: `created_at` en el mismo minuto e `excel_extra` de importación).
- **Excedente corregible:** \((n-1) \times |monto|\) por grupo CONFIRMED/LIKELY.

### Resultados agregados

| Clasificación | Grupos | Excedente (PEN) |
|---------------|-------:|----------------:|
| CONFIRMED_DUPLICATE | 502 | **426 034,61** |
| LIKELY_DUPLICATE | 5 | 1 656 |
| LEGITIMATE_RECURRING | 0* | 0 |

\*Las cuotas mensuales legítimas **no** caen en la misma clave (cambian de `fecha`); no se confunden con duplicados mismo día.

### Excedente por categoría (CONFIRMED)

| Canon | Grupos | Filas | Excedente PEN |
|-------|-------:|------:|--------------:|
| `financiero_prestamo` | 227 | 752 | **301 353** |
| `administrativo_empresa` | 57 | 328 | **39 932** |
| `planilla_laboral` | 16 | 37 | **57 450** |
| `operativo_vehiculo` | 152 | 311 | **17 492** |
| `representacion_interna` | 24 | 57 | **3 985** |
| Otros | 26 | — | **~7 000** |

**Origen probable:** reimportación Excel / doble corrida de scripts (`hasExcelExtra` en muestras; ej. planilla SUELDOS dos filas creadas 27 s aparte el 2026-07-07).

**Importe realmente duplicado (demostrable):** hasta **426 035 PEN** bajo regla CONFIRMED; **no** certificar el total sin revisar muestras por categoría (planilla podría ser 2 colaboradores con mismo monto).

### Matriz de duplicados

Detalle de los **507 grupos** (sin IDs de fila en export público):  
`docs/audit-artifacts/LA-MONEDA-FI-CP-003-duplicate-matrix.json`  
IDs completos en investigación interna / script para uso post-aprobación.

---

## B02.2 — Gastos operativos sin vehículo (104 + 7)

### 104 filas `tipo_gasto = operativo_vehiculo`, `vehicle_id` null — **28 297 PEN**

| Hipótesis | Cantidad | Acción propuesta |
|-----------|----------:|------------------|
| `REVIEW_MANUAL` | 100 | Validar texto; si es flota, → `operativo_flota_general` |
| `LIKELY_FLOTA_GENERAL` | 4 | Reclasificación mínima (sin `vehicle_id`) |
| Placa recuperable en texto | 0 | No forzar asignación |

**Impacto:** en **utilidad por vehículo** si se dejan como operativo sin unidad distorsionan ranking; **resultado neto global** no cambia. Reclasificar a flota general **mueve** monto de “operativo bucket” a capa negocio en cascada.

### 7 registros COMPRA ACTIVO / canon incorrecto — **3 805 PEN**

Todos motivo **«Compra terreno»** con `tipo_gasto` = `representacion_interna` (6) u `otros_gastos_varios` (1).  
**No** son error de vehículo; son **clasificación de capa** (CAPEX terreno vs representación).

---

## B02.3 — Inversiones sin vehículo (80) — **751 793,51 PEN**

| Naturaleza (hipótesis) | Filas | Interpretación |
|--------------------------|------:|----------------|
| `COMPRA_ACTIVO_FLOTA` | 48 | Compra/adquisición vehículo sin vincular unidad aún |
| `REINVERSION_NEGOCIO_SIN_UNIDAD` | 23 | Pagos parciales/cuotas texto libre |
| `ACTIVO_NO_VEHICULO` | 9 | Terreno, etc. |

**Origen de fondos / destino (conceptual):**

- **Destino:** activos (vehículos 48+), terreno (9), misc (23).
- **Origen:** reinversión utilidades (`inversion_compra`), **no** aporte accionista (`aportes_accionistas` separado).
- **Duplicación con** `inversiones_generales_vehiculo`: posible solapamiento conceptual con ficha CAPEX; reconciliar en B03 con reglas anti-doble conteo.

**Impacto utilidad:** ya excluidos de utilidad real; **impacto neto:** en capa **inversiones** de cascada.

---

## B02.4 — Garantías

| Campo | Valor |
|-------|-------|
| Ingreso | 1 fila, **240 PEN**, `tipo: GARANTÍAS`, `sub_tipo: PARCIAL`, vehículo **55** |
| Comentario | Ejecución / pérdida garantía conductor (< 1 mes) |
| Módulo | 168 `guarantee_movements` (paralelo) |

**Naturaleza:** **no** ingreso de alquiler; operativamente **compensación por garantía ejecutada / no reembolsable**.

| Tratamiento propuesto | Resultados | Pasivos | Caja |
|----------------------|------------|---------|------|
| Reclasificar a ingreso **extraordinario** o partida fuera de alquiler; alinear con módulo garantías | −240 del alquiler si se corrige | No crear pasivo si es ingreso definitivo por ejecución | Cobro ya registrado en método de pago del ingreso |

**Sin retirar de producción** hasta aprobación.

---

## B02.5 — Contrato financiero canónico (propuesta)

**Jerarquía alineada a** `src/utils/businessResult.ts` (`buildCascadaFinanciera`) **y Cuadro Resumen** — mismo periodo: histórico completo.

### Fuentes

- Ingresos: `public.ingresos`, `ingresoMontoPEN`.
- Gastos: `public.gastos`, agregados RPC `get_gastos_financial_summary`.

### Cascada autoritativa (PEN)

| Paso | Fórmula | Monto |
|------|---------|------:|
| Ingresos | Σ ingresos PEN | **6 473 383,38** |
| (−) Gastos operativos | `operativo_vehiculo` + `operativo_flota_general` | 1 744 983,70 |
| **= Resultado operativo** | ingresos − op | **4 728 399,68** |
| (−) Capa negocio | admin + planilla + representación + otros + globales | 1 451 529,75 |
| **= Resultado del negocio** | op − negocio | **3 276 869,93** |
| (−) Gastos financieros | `financiero_prestamo` | 1 732 677,11 |
| **= Resultado después de gastos financieros** | negocio − financiero | **1 544 192,82** |
| (−) Inversiones registradas | `inversion_compra` | 1 010 359,71 |
| **= Resultado neto** | ingresos − Σ todos gastos | **533 833,11** |

### Por qué coexisten 533k, 4,73M y 4,94M

| Indicador | Valor | Definición |
|-----------|------:|------------|
| **Resultado neto** | 533 833 | Cascada final; **incluye** financiero, inversión, planilla, admin |
| **Utilidad operativa (bucket)** | 4 728 400 | = **Resultado operativo** de Resumen (no es neto) |
| **Utilidad real aprox.** | 4 935 490 | Ingresos **con** `vehicle_id` − gastos **con** `vehicle_id` excl. financiero/inversión/globales/representación (`utilidadReal.ts`) |
| **Delta 207k** | — | Ingresos sin vehículo casi nulos; utilidad real **incluye más ingresos vehiculares** y **excluye menos gastos** que el bucket op. puro |

**Regla de producto:** no reemplazar silenciosamente KPIs; etiquetar en UI: “Resultado operativo (cascada)” vs “Utilidad por vehículo (utilidad real)”.

### Indicadores de flujo (propuesta — no implementados)

| # | Indicador | Definición propuesta |
|---|-----------|----------------------|
| 1 | Resultado operativo | Igual cascada |
| 2 | Resultado del negocio | Igual cascada |
| 3 | Post financiero | Igual cascada |
| 4 | Flujo operativo efectivo | Cobros ingreso alquiler − pagos operativos (por `metodo_pago` / cuenta) |
| 5 | Flujo inversión | Σ `inversion_compra` + CAPEX documentado (salidas) |
| 6 | Flujo financiación | Σ `financiero_prestamo` + movimientos préstamo/aportes (sin mezclar utilidad) |
| 7 | Variación neta caja | 4+5+6 en ventana |
| 8 | Saldo final esperado | Saldo apertura + variación |
| 9 | Efectivo disponible | Saldo − compromisos (garantías reembolsables, pasivo) |

Respeta: intereses = cuota ordinaria (Addendum); reinversión ≠ aporte externo; retiros en `aportes_accionistas`.

---

## B02.6 — Desbloqueo control de caja (futuro)

| Aspecto | Propuesta |
|---------|-----------|
| Viabilidad | **CONDITIONAL READY** sin sanear historia completa |
| Fecha efectiva apertura sugerida | **2026-01-01** (o fecha acordada) |
| Saldo inicial | Manual editable, una vez, con auditoría |
| Alcance | Solo movimientos con `fecha >= apertura` desde `ingresos`/`gastos`/`payment_accounts` |
| Doble conteo | **Excluir** de caja automática: `gastos_caja`, `caja_negocio_vehiculo` |
| Retroactivos | Ajustes manuales con tipo `opening_adjustment` (nueva entidad futura) |
| Hallazgos históricos que **no** bloquean caja futura | Duplicados import (riesgo en nuevos altas); sin vehículo; garantías aisladas |
| Bloqueos que **sí** afectan ROI/TIR histórica | Duplicados financiero (~301k excedente); mezcla PEN/USD en aportes; falta serie capital |

**ROI/TIR:**  
- ROI empresarial: **CONDITIONAL READY** con capital de `inversiones_generales` + neto acumulado.  
- TIR/XIRR: **BLOCKED** hasta serie única de flujos de capital/aportes/préstamos en PEN fechados.

---

## B02.7 — Correcciones mínimas propuestas (matriz)

| ID | Hallazgo | Registros | Monto | Estado → propuesto | Impacto neto (sim.) | Aprobación |
|----|----------|----------:|------:|-------------------|---------------------|------------|
| FI-B02-C001 | Duplicados CONFIRMED (muestreo por canon) | hasta 1 045 filas excedente | 426 035 | Eliminar/fusionar duplicados confirmados por lote | **+426 035** en neto *si todo es válido* | **Sí** |
| FI-B02-C002 | 7 COMPRA ACTIVO terreno | 7 | 3 805 | `otros` o capa inversión no vehículo | Neutro en neto | Sí |
| FI-B02-C003 | Ingreso GARANTÍAS | 1 | 240 | Extraordinario / ajuste P&L | −240 en alquiler si reclasifica | Sí |
| FI-B02-C004* | 104 op. sin vehículo | 104 | 28 297 | → `operativo_flota_general` donde aplique | Mueve capa cascada | Sí |
| FI-B02-C005* | 80 inv. sin vehículo | 80 | 751 794 | Vincular `vehicle_id` solo con evidencia | Utilidad por unidad | Sí |

\*A preparar en B03 con listados detallados en JSON de investigación.

**Simulación (no aplicada):**

| Escenario | Resultado neto PEN |
|-----------|-------------------:|
| Baseline | 533 833,11 |
| − excedente duplicados CONFIRMED | **959 867,72** |
| − CONFIRMED + LIKELY | 961 523,72 |

---

## Plan técnico mínimo (B03+)

1. **Caja:** tabla `cash_ledger` + `opening_balance` por empresa/fecha; UI conciliación leyendo `payment_accounts` (sin tocar préstamos en worktree loans).
2. **Duplicados:** job batch con lista blanca de IDs aprobados por propietario (por canon, empezar `financiero_prestamo`).
3. **KPI:** constantes compartidas exportando `buildCascadaFinanciera` + etiquetas utilidad real.
4. **Clasificación:** pantalla revisión masiva solo para FI-B02-C004/C002 (sin refactor global).

---

## T08 — Estados de funcionalidades

| Funcionalidad | Estado |
|---------------|--------|
| Contrato financiero documentado | **READY** (propuesta CP-003) |
| Correcciones datos históricos | **BLOCKED** (sin aprobación) |
| Flujo caja futuro con apertura | **CONDITIONAL READY** |
| Conciliación manual | **READY** (cuentas existen) |
| Saldo disponible | **CONDITIONAL READY** |
| ROI empresarial | **CONDITIONAL READY** |
| TIR / XIRR | **BLOCKED** |
| Unificación UI KPI | **BLOCKED** hasta B03 autorizado |

---

## Bitácora acumulativa

| Checkpoint | Fase | Nota |
|------------|------|------|
| LA-MONEDA-FI-CP-001 | B00 | Auditoría arquitectura |
| LA-MONEDA-FI-CP-002 | B01 | Certificación 100% datos |
| **LA-MONEDA-FI-CP-003** | **B02** | Duplicados acotados; contrato financiero; simulación; caja CONDITIONAL |

**No iniciar B03** (correcciones en prod / UI KPI) sin presentar evidencia y autorización explícita.

### Actualización RESUME-01 (2026-12-02)

- Suspensión por disco: ver [DISK-RECOVERY-01.md](DISK-RECOVERY-01.md). Continuidad FI recuperada en [LA-MONEDA-FINANCIAL-INTELLIGENCE-RESUME-01.md](LA-MONEDA-FINANCIAL-INTELLIGENCE-RESUME-01.md).
- Checkpoint **sigue en CP-003**. B03 declarado **READY FOR AUTHORIZATION** (caja por fecha apertura); sin CP-004 hasta implementación sustantiva.
- Préstamos: worktree `feature/loans-upgrade-01` @ `7bb8ded` (independiente de FI).

---

*Fin B02 — LA-MONEDA-FI-CP-003*