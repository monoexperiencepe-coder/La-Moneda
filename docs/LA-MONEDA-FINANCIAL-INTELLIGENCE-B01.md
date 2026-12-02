# LA-MONEDA-FINANCIAL-INTELLIGENCE-01 — Fase B01 (Addendum 002)

**Checkpoint:** `LA-MONEDA-FI-CP-002`  
**Fecha:** 2025-11-30  
**Continuidad:** [B00](LA-MONEDA-FINANCIAL-INTELLIGENCE-B00.md) · [CP-001](audit-artifacts/LA-MONEDA-FI-CP-001-b00-aggregate.json) · Roadmap B00 intacto  
**Alcance:** Solo lectura — sin cambios de datos, código funcional, migraciones, commits ni despliegues.

### Definiciones del propietario (preservadas)

| Fuente | Contenido |
|--------|-----------|
| **Addendum 001** (continuidad textual) | Los datos actuales se consideran **correctamente parametrizados**; se pide certificación antes del motor financiero, **sin asumir** corrección solo porque el sistema permite registrar. |
| **Addendum 002 / T04** | Las **cuotas ordinarias de préstamo = pago de intereses**, sin amortización de capital en la cuota habitual. |
| **B00 §G** | Preguntas abiertas de definición (operativa vs neto, corte caja negocio, prorrateo, etc.) siguen vigentes para el motor. |

**Evidencia machine-readable:**

- Certificación completa: [LA-MONEDA-FI-CP-002-b01-certification.json](audit-artifacts/LA-MONEDA-FI-CP-002-b01-certification.json)
- Resumen hallazgos: [LA-MONEDA-FI-CP-002-findings-summary.json](audit-artifacts/LA-MONEDA-FI-CP-002-findings-summary.json)
- Script reproducible: `scripts/audit_fi_b01_certification_readonly.mjs`

---

## 1. Resumen ejecutivo de certificación

| Dimensión | Veredicto |
|-----------|-----------|
| **Cobertura automática** | **100%** — 16 601 gastos + 4 573 ingresos del tenant auditado |
| **Parametrización `tipo_gasto`** | **PASS** con matices — 0 filas `pendiente_revision`; todos los gastos mapean a canónico `gastos_canonical_tipo_gasto` |
| **Consistencia agregados** | **PASS** — Σ gastos escaneo = RPC `get_gastos_financial_summary` (Δ 0) |
| **Asignación vehículo** | **REVIEW** — 4 293 gastos sin `vehicle_id` (≈ **4 077 100 PEN**); mayoría **legítima** por diseño |
| **Préstamos vs regla intereses** | **PASS** — 0 tramos con evento “amortización” en `prestamos_tramos` |
| **Doble contabilidad masiva** | **FAIL no demostrado** — duplicados heurísticos **REVIEW** (507 grupos / 1 552 filas / ≈ **648 670 PEN** posible eco de importación) |
| **Preparación motor (T08)** | Mayoría **BLOCKED**; **CONDITIONAL READY** en conciliación manual y ROI si se aceptan definiciones B00 |

**Conclusión para el propietario:** La clasificación por **`tipo_gasto` canónico** es **coherente y estable** con la app y el RPC. Las inconsistencias **no invalidan** el criterio de “datos parametrizados”, pero **sí limitan** utilidad por vehículo y ROI hasta resolver casos **REVIEW** (≈ **132 000 PEN** con reglas estrictas + hasta **~752 000 PEN** de `inversion_compra` sin unidad que pueden ser válidos).

---

## T01 — Inventario de categorías financieras

### Gastos — buckets canónicos (`public.gastos.tipo_gasto` → RPC)

| Identificador | Registros | Importe (PEN) | Periodo | Función actual | Función correcta (reglas app) | Resultados | Caja | Activos | Pasivos |
|---------------|-----------:|--------------:|---------|----------------|-------------------------------|------------|------|---------|---------|
| `operativo_vehiculo` | 12 153 | 1 556 820.30 | 2018-12 … 2026-12 | OPEX unidad | Idem | Utilidad real / operativa | Egreso operativo | — | — |
| `financiero_prestamo` | 2 612 | 1 732 677.11 | 2018-12 … 2026-11 | Servicio deuda | Intereses / cuotas (T04) | Resultado neto | Egreso financiero | — | ↓ interés, no capital* |
| `planilla_laboral` | 153 | 1 191 490.00 | 2019-02 … 2026-10 | OPEX empresa | Idem | Neto / impacto no operativo | Egreso | — | — |
| `inversion_compra` | 144 | 1 010 359.71 | 2019-01 … 2026-11 | Reinversión flota | CAPEX reinvertido | Excl. utilidad real | Egreso inversión | ↑ activo | — |
| `operativo_flota_general` | 409 | 188 163.40 | 2019-02 … 2026-11 | OPEX flota | Idem | Utilidad operativa flota | Egreso | — | — |
| `representacion_interna` | 530 | 134 165.25 | 2019-02 … 2026-11 | Socios/familia | Idem | Impacto no operativo | Egreso | — | — |
| `administrativo_empresa` | 523 | 95 039.50 | 2019-06 … 2026-11 | Admin | Idem | Neto | Egreso | — | — |
| `otros_gastos_varios` | 46 | 20 538.00 | — | Varios | Idem | Neto | Egreso | — | — |
| `gastos_globales` | 31 | 10 297.00 | — | Global | Idem | Excl. utilidad vehículo | Egreso | — | — |

\*Capital en `prestamos_financieros.capital_actual_estimado`; movimientos de capital vía tramos, no vía cada cuota ordinaria (alineado con Addendum T04).

Inventario **completo** (3 451 líneas: subtipos Dim Fact, sub_tipo ingresos, etc.): JSON de certificación, clave `categoryInventory`.

### Ingresos (`public.ingresos`)

| Nombre | Identificador | Registros | Importe ~PEN | Tabla | Función actual |
|--------|---------------|-----------:|-------------:|-------|----------------|
| Alquiler | `tipo: ALQUILER` | 4 572 | 6 473 143.38 | ingresos | Ingreso operativo principal |
| Garantías (legacy) | `tipo: GARANTÍAS` | 1 | 240.00 | ingresos | **REVIEW** — módulo garantías es paralelo |

Catálogo UI extraordinarios: `src/data/ingresoAlcanceCatalog.ts` (DEVOLUCION, SEGURO, VENTA, …).

### Otros módulos (T01)

| Dominio | Tabla | Registros | Notas |
|---------|-------|----------:|-------|
| Inversión inicial propietario / CAPEX | `inversiones_generales_vehiculo` | 101 | Ficha compra; no es `inversion_compra` |
| Legacy Excel inversiones | `inversiones_vehiculo` | 82 | Histórico |
| Reinversión con utilidades | `gastos` (`inversion_compra`) | 144 | Finanzas → Inversiones → utilidad |
| Aportes / retiros capital | `aportes_accionistas` | 8 | Σ bruto mixto monedas ≈ 53 462.66 (validar PEN/USD) |
| Préstamos | `prestamos_financieros` | 42 | Capital est. Σ ≈ 1 296 939 |
| Garantías | `driver_guarantees` / `guarantee_movements` | 110 / 168 | **Fuera P&L** |
| Caja paralela Excel | `gastos_caja` | 3 839 | Σ ≈ 3 552 279 — no en resultado neto |
| Utilidad histórica | `caja_negocio_vehiculo` | 2 992 | Σ ≈ 4 359 526 — referencial |
| Cuentas de pago | `payment_accounts` | 26 | Base conciliación futura |

---

## T02 — Validación automatizada (100% registros)

| Control | Resultado |
|---------|-----------|
| Gastos escaneados | 16 601 / 16 601 |
| Ingresos escaneados | 4 573 / 4 573 |
| `tipo_gasto` inválido / sin canónico | **0 FAIL** |
| Monto cero / no numérico | **0 FAIL** (muestra) |
| `pendiente_revision` | **0** |
| Ingresos sin vehículo (no EXTRAORDINARIO) | **0** |
| Heurística duplicados (fecha+monto+vehículo+canon+motivo) | **REVIEW** — 1 552 filas |
| `COMPRA ACTIVO` en Fact con canon ≠ inversión | **REVIEW** — 7 filas, **3 805 PEN** |
| `operativo_vehiculo` explícito sin `vehicle_id` | **REVIEW** — 104 filas, **28 297 PEN** |

**No contabilizado como error:** gastos con `monto` positivo y `signo` `-` (convención BD).

**Anomalías confirmadas (FAIL):** ninguna masiva tras reglas calibradas.

**Validación humana requerida:** duplicados importación, 80 `inversion_compra` sin unidad (**751 794 PEN**), 1 ingreso GARANTÍAS vs módulo garantías.

---

## T03 — Certificación de inversiones

| Origen de capital | Fuente | Cantidad | Nota |
|-------------------|--------|----------|------|
| **Aportes propietarios** | `aportes_accionistas` | 8 movimientos | Capital **externo**; no confundir con `inversion_compra` |
| **Reinversión utilidades** | `gastos.inversion_compra` | 144 / **1 010 359.71 PEN** | **No** es aporte externo |
| **Ficha CAPEX / compra** | `inversiones_generales_vehiculo` | 101 filas (1 por vehículo vivo) | Histórico USD/PEN compra |
| **Financiado con préstamos** | `prestamos_financieros` + gastos `financiero_prestamo` | 42 préstamos; gastos financieros 1.73M PEN | Flujo de capital/deuda **separado** de compra activo |

**Duplicación potencial:** `COMPRA ACTIVO` en Fact (70 filas, 818 574 PEN) vs `inversion_compra` (144) — **REVIEW** si mismo evento se registró en ambos conceptos.

**Reconstrucción histórica:** factible por vehículo uniendo `inversiones_generales` + Σ `inversion_compra` por `vehicle_id`; no hay ledger único hoy.

---

## T04 — Certificación de préstamos

| Verificación | Estado |
|--------------|--------|
| Capital registrado (`monto_original` / `capital_actual_estimado`) | **PASS** — 42 préstamos, Σ capital est. **1 296 939** |
| Tramos tipo amortización en cuota ordinaria | **PASS** — 0 eventos `amortiz*` en `prestamos_tramos` |
| Gastos financieros en `gastos` | **PASS** — 2 612 filas / **1 732 677 PEN** (incl. etiquetas legacy Fact tipo `cuota mpba`, `cuota abuela`) |
| Préstamo contabilizado como ingreso operativo | **PASS** — 0 ingresos tipo préstamo/financiamiento detectados |
| Pagos duplicados gasto + tramo | **NOT AVAILABLE** — no hay enlace FK automático gasto↔préstamo |

**Alineación Addendum T04:** el modelo **no** reduce capital automáticamente por cada pago en `gastos`; coherente con intereses-only en cuota ordinaria.

---

## T05 — Gastos sin vehículo (4 293)

| Canon sin `vehicle_id` | Filas | Suma PEN | ¿Legítimo empresarial? |
|------------------------|------:|---------:|------------------------|
| `financiero_prestamo` | 2 486 | 1 666 687 | **Sí** — deuda empresa |
| `planilla_laboral` | 153 | 1 191 490 | **Sí** |
| `inversion_compra` | 80 | 751 794 | **REVIEW** — puede ser compra antes de alta vehículo |
| `representacion_interna` | 530 | 134 165 | **Sí** |
| `operativo_flota_general` | 409 | 188 163 | **Sí** |
| `administrativo_empresa` | 454 | 85 670 | **Sí** |
| `operativo_vehiculo` | 104 | 28 297 | **REVIEW** — deberían llevar unidad |
| `otros_gastos_varios` / `gastos_globales` | 77 | 30 835 | **REVIEW** caso a caso |

**Impacto monetario REVIEW estricto:** **28 297 + 3 805 + 240 (ingreso)** ≈ **32 342 PEN** confirmables como asignación/categoria.  
**Impacto REVIEW ampliado (heurística “candidatos unidad”):** ≈ **99 534 PEN** (no auto-FAIL).

---

## T06 — Conciliación cuadro resumen (mismas fuentes, histórico completo)

| Concepto | Fórmula (reproducida) | Monto PEN |
|----------|------------------------|----------:|
| **Resultado neto global** | Σ ingresos PEN − Σ gastos | **533 833.11** |
| **Resultado neto (RPC)** | ingresos − `total_gastos` RPC | **533 833.11** (Δ 0) |
| **Utilidad operativa (bucket)** | ingresos − operativo_vehículo − operativo_flota_general | **4 728 399.68** |
| **Utilidad real aprox. (app)** | ingresos con vehículo − gastos vehículo incluidos en `utilidadReal` | **4 935 490.08** |
| **Después de excluir financiero (heurístico)** | neto + Σ financiero_prestamo | **2 266 510.22** |
| **Inversión con utilidad (gastos)** | bucket `inversion_compra` | **1 010 359.71** |

**Diferencias explicadas:** el resultado neto (**533k**) es **mucho menor** que utilidad operativa (**4,7M**) porque el neto **incluye** planilla, financiero, inversión, representación y gastos sin vehículo. No es error de datos; es **definición distinta**.

**Módulos paralelos (no sumar al neto):** `gastos_caja` (~3,55M), `caja_negocio_vehiculo` (~4,36M).

---

## T07 — Matriz de hallazgos (extracto)

| ID | Estado | Descripción | Registros | Monto PEN | Corrección mínima | Riesgo |
|----|--------|-------------|----------:|----------:|-------------------|--------|
| FI-B01-H0001 | **PASS** | Canónico `tipo_gasto` + RPC = 100% gastos | 16 601 | — | Ninguna | — |
| FI-B01-H0002 | **REVIEW** | Gastos sin vehículo — mixto legítimo | 4 293 | 4 077 100 | Solo reasignar 104 op. vehículo | Alto si prorrateo automático |
| FI-B01-H0003 | **REVIEW** | `operativo_vehiculo` sin `vehicle_id` | 104 | 28 297 | Asignar `vehicle_id` o reclasificar flota | Bajo |
| FI-B01-H0004 | **REVIEW** | `inversion_compra` sin vehículo | 80 | 751 794 | Vincular unidad o documentar compra flota | Medio |
| FI-B01-H0005 | **REVIEW** | Duplicados potenciales importación | 1 552 | 648 670 | Muestreo manual 20 grupos | Alto si borrado masivo |
| FI-B01-H0006 | **REVIEW** | `COMPRA ACTIVO` fuera `inversion_compra` | 7 | 3 805 | Mover categoría en UI clasificación | Bajo |
| FI-B01-H0007 | **PASS** | Préstamos sin tramos amortización ordinaria | 42 | — | Ninguna | — |
| FI-B01-H0008 | **REVIEW** | Ingreso `GARANTÍAS` en P&L | 1 | 240 | Mover a módulo o extraordinario | Bajo |
| FI-B01-H0009 | **PASS** | Garantías no en utilidad (diseño) | 168 mov. | — | Ninguna | — |
| FI-B01-H0010 | **NOT AVAILABLE** | Conciliación gasto↔cuenta bancaria | — | — | Motor caja B02+ | — |

Listado ampliado (≤500 ítems): JSON `findings`.

### Cuantificación económica de inconsistencias

| Severidad | Monto PEN (rango) |
|-----------|------------------:|
| Corrección recomendada inmediata | ≈ **32 000** |
| REVIEW inversiones sin unidad | hasta **752 000** |
| Duplicados (si se confirmaran todos) | hasta **649 000** |
| **PASS (resto base)** | Mayoría del volumen |

---

## T08 — Certificación de preparación

| Funcionalidad | Estado | Motivo |
|---------------|--------|--------|
| Flujo de caja empresarial | **BLOCKED** | Sin ledger ni saldos |
| Saldo inicial editable | **BLOCKED** | No existe entidad |
| Conciliación manual | **CONDITIONAL READY** | `payment_accounts` + métodos en registros |
| Saldo disponible | **BLOCKED** | Sin motor caja |
| ROI empresarial | **CONDITIONAL READY** | Capital en inversiones + aportes; definir anti-doble conteo |
| TIR / XIRR empresarial | **BLOCKED** | Flujos fechados capital/aportes incompletos |
| TIR capital propio | **BLOCKED** | Idem + retiros sin serie unificada |

---

## Entregables (checklist)

| # | Entregable | Ubicación |
|---|------------|-----------|
| 1 | Informe certificación B01 | Este documento |
| 2 | Inventario categorías | JSON `categoryInventory` |
| 3 | Matriz anomalías | §T07 + `findingsSummaryByRule` |
| 4 | Cuantificación económica | §T07 tabla |
| 5 | Cobertura validación | **100%** gastos/ingresos tenant |
| 6 | Correcciones mínimas | Ver abajo |
| 7 | Roadmap optimizado | Ver abajo |
| 8 | Bitácora acumulativa | §Bitácora |
| 9 | Checkpoint **LA-MONEDA-FI-CP-002** | Activo |

### Propuesta de correcciones mínimas (sin implementar)

1. Revisión manual de **104** gastos `operativo_vehiculo` sin unidad (28k PEN).  
2. Validar **80** `inversion_compra` sin unidad (política compra flota).  
3. Reclasificar **7** `COMPRA ACTIVO` (3,8k PEN).  
4. Muestreo **507** grupos duplicados — no borrado masivo.  
5. Unificar criterio **ingreso GARANTÍAS** vs módulo garantías.  
6. **No** refactor global de `tipo_gasto` (PASS en agregado).

### Roadmap optimizado (post-certificación)

| Paso | Acción | Depende |
|------|--------|---------|
| B02 | Congelar **una** definición KPI (neto vs operativa) en UI | Autorización |
| B02.1 | Panel REVIEW 104+7 registros | Operación |
| B03 | Reglas prorrateo / bloqueo op. sin vehículo | Política dueño |
| B04 | Ledger lectura (vista) sin cambiar tablas fuente | B02 |
| B05 | Flujo caja + saldo inicial | Ledger |
| B06 | ROI por vehículo | B04 + capital único |

**No iniciar B02 sin autorización expresa.**

---

## Bitácora maestra acumulativa

| Checkpoint | Fase | Fecha | Decisiones |
|------------|------|-------|------------|
| LA-MONEDA-FI-CP-001 | B00 Auditoría arquitectura + KPIs | 2025-11-30 | Evidencia base; múltiples utilidades |
| **LA-MONEDA-FI-CP-002** | **B01 Certificación datos** | **2025-11-30** | **100% scan; PASS parametrización canónica; REVIEW asignación vehículo/duplicados; préstamos PASS T04** |
| **LA-MONEDA-FI-CP-003** | **B02 Resolución hallazgos** | 2025-11-30 | Ver [B02](LA-MONEDA-FINANCIAL-INTELLIGENCE-B02.md) |
| LA-MONEDA-FI-CP-004 | (reservado) B03 correcciones / KPI | Pendiente | — |

---

*Fin B01 Addendum 002 — CP-002*