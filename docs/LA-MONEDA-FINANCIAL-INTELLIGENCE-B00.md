# LA-MONEDA-FINANCIAL-INTELLIGENCE-01 — Fase B00

**Checkpoint:** `LA-MONEDA-FI-CP-001`  
**Fecha auditoría:** 2025-11-30 (sesión agente)  
**Alcance:** Solo lectura. Sin cambios a BD, migraciones, reglas de negocio ni despliegues.  
**Evidencia agregada producción:** `docs/audit-artifacts/LA-MONEDA-FI-CP-001-b00-aggregate.json`, `scripts/audit_vehicle_ids_output.json` (2025-12-01).

---

## A. Resumen ejecutivo (propietario)

Hoy La Moneda **sí registra** ingresos por alquiler y una amplia contabilidad de gastos por vehículo y por empresa en Supabase, pero **no existe un único “número de ganancia” confiable** que coincida con contabilidad, flujo de caja y retorno sobre capital.

**Hechos verificados (producción, tenant `07593982-08e6-450c-8abe-4bf590609dd7`):**

| Métrica | Valor |
|---------|------:|
| Vehículos activos | 101 |
| Conductores con registro | 101 |
| Ingresos (filas) | 4 573 |
| Suma ingresos (~PEN, lógica app) | 6 473 383.38 |
| Gastos (filas) | 16 601 |
| Suma gastos (RPC global) | 5 939 550.27 |
| **Resultado neto app** (ingresos − todos los gastos) | **~533 833 PEN** |
| Utilidad histórica importada (`caja_negocio_vehiculo`) | 2 992 filas (referencial Excel) |
| Gastos sin vehículo | 4 293 filas |
| Indisponibilidad (`vehicle_downtime`) | 0 filas en uso |
| Garantías conductores | 110 / 168 movimientos (aisladas del P&L) |

**Interpretación para decisiones:**

1. El **resultado neto** del hub (~533k) **incluye** préstamos, inversión con utilidad, admin y globales como “gasto”; no separa utilidad operativa ni caja.
2. La **utilidad por vehículo** en pantallas principales usa **ingresos − gastos operativos filtrados** (`utilidadReal.ts`), distinto del resultado neto y distinto del margen legacy con descuentos.
3. **`caja_negocio_vehiculo`** es histórico importado; el flag `UTILIDAD_CALCULO_AUTOMATICO_ACTIVO = false` impide mezclar automáticamente histórico + meses nuevos en KPIs operativos híbridos.
4. **No hay ROI, TIR, depreciación, impuestos modelados ni conciliación bancaria** en el sistema actual.
5. **Descuentos/rebajes** al conductor no persisten (UI desactivada); afectan fórmulas legacy si existían datos en sesión antigua.

**Conclusión:** El propietario puede ver **aproximaciones útiles** de rentabilidad por unidad y tendencia mensual, pero **no puede afirmar con certeza contable** cuánto gana por día/mes/año ni el retorno sobre capital invertido sin un motor financiero nuevo (fase B01+) y reglas de negocio explícitas.

---

## B. Inventario técnico

### B.1 Git y workspace

| Ítem | Valor |
|------|-------|
| Workspace | `c:\LA MONEDA` |
| Remote | `origin` → `https://github.com/monoexperiencepe-coder/La-Moneda.git` |
| Rama | `main` |
| HEAD | `70b7eb7` — fix(lm-04): paginate latest control_fechas RPC past PostgREST 1k cap |
| Estado | Limpio salvo `supabase/.temp/cli-latest` (sin stage) |
| Ramas locales notables | `feature/modulo-garantias`, `codex/fix-garantia-initial-deposit` |

### B.2 Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind, React Router 7, Recharts, Lucide.
- **Backend:** Supabase (Postgres + Auth + Realtime + RPC).
- **Cliente:** `@supabase/supabase-js` v2.
- **E2E:** Playwright; scripts Node para importación/auditoría Excel.

### B.3 Arquitectura lógica

```mermaid
flowchart TB
  subgraph UI
    Pages[pages/* Hub + detalle]
    Forms[components/Forms]
    Guards[SectionGuard + permissions]
  end
  subgraph State
    Auth[AuthContext]
    Reg[RegistrosContext / useRegistros]
    Pay[PaymentSettingsContext]
  end
  subgraph Calc
    UO[utilidadOperativa.ts]
    UR[utilidadReal.ts]
    FG[financialGlobalKpis.ts]
    GFS[gastosFinancialSummary RPC]
    CALC[calculations.ts]
  end
  subgraph Data
    SVC[services/* → Supabase tables/RPC]
    RT[useEmpresaRegistrosRealtime]
  end
  Pages --> Reg
  Pages --> Calc
  Reg --> SVC
  RT --> Reg
  Auth --> Guards
  SVC --> DB[(Postgres RLS)]
```

### B.4 Módulos de negocio (rutas principales)

| Dominio | Rutas | Tablas / servicios |
|---------|-------|---------------------|
| Finanzas | `/finanzas/*` ingresos, gastos, resumen, utilidad-operativa, caja-negocio, gastos-caja, inversiones, financiamiento | `ingresos`, `gastos`, RPC `get_gastos_financial_summary`, `caja_negocio_vehiculo`, `gastos_caja`, `inversiones_*`, `prestamos_financieros`, `aportes_accionistas` |
| Vehículos | `/vehiculos/*` | `vehiculos`, `unidades`, `inversiones_generales_vehiculo` |
| Operaciones | conductores, mantenimiento, garantías, disponibilidad | `conductores`, `kilometrajes`, `control_fechas`, `driver_guarantees`, `vehicle_downtime` |
| Reportes | `/reportes`, `/finanzas/reportes` | Helpers analytics + mismas fuentes |
| IA | `/asistente`, clasificación | `ai_*` tablas, copilot tools |
| Admin | usuarios, conciliación subtipos | `user_profiles`, audit logs |

### B.5 Contexto de datos

- **`useRegistros`:** bootstrap paginado de ingresos/gastos; gastos en scope `recent` (~1000) vs `full` (histórico); summary RPC para totales globales.
- **`useUtilidadRealCalculos` / `useEnsureGastosFullForUtilidad`:** fuerzan carga completa de gastos antes de KPIs de utilidad.
- **Realtime:** invalidación/selectiva en tablas incl. `caja_negocio_vehiculo`, `gastos`, `ingresos`.

### B.6 Esquema Supabase (referencia repo)

`supabase/schema_reference.sql` documenta núcleo; migraciones añaden: RLS por `empresa_id`, garantías, payment_accounts, vehicle_downtime, pendientes, funciones `get_gastos_financial_summary`, `gastos_canonical_tipo_gasto`, etc. (133 archivos `.sql` en `supabase/`).

**Tablas financieras clave:**

| Tabla | Rol |
|-------|-----|
| `ingresos` | Cobros / alquiler (PEN/USD, `ingresoMontoPEN`) |
| `gastos` | Egresos clasificados por `tipo_gasto` |
| `gastos_caja` | Caja general Excel (paralela, no mezclada a utilidad vehículo) |
| `caja_negocio_vehiculo` | Utilidad mensual importada por vehículo |
| `inversiones_vehiculo` / `inversiones_generales_vehiculo` | CAPEX histórico y ficha compra |
| `prestamos_financieros` / `prestamos_tramos` | Deuda informativa + tramos |
| `aportes_accionistas` | Aportes y retiros |
| `driver_guarantees` / `guarantee_movements` | Garantías (fuera P&L) |

---

## C. Mapa de flujos financieros

```mermaid
flowchart LR
  subgraph Ingresos_op
    ALQ[Alquiler / cobros]
    ALQ --> T_ING[public.ingresos]
  end
  subgraph Egresos
    T_GAS[public.gastos]
    T_GAS -->|tipo operativo_vehiculo| UOP[Utilidad operativa vehículo]
    T_GAS -->|admin/financiero/inversión| RES[Resultado neto global]
    T_GAS -->|sin vehicle_id| FLOTA[Gasto flota / global]
  end
  subgraph Paralelo
    CAJA[gastos_caja]
    CN[caja_negocio_vehiculo]
  end
  T_ING --> UOP
  T_ING --> RES
  CN -.->|referencial histórico| UOP
  CAJA -.->|no entra utilidad vehículo| X[Conciliación manual]
  GAR[garantías] -.->|aislado| X
```

**Flujo operativo → finanzas:** conductor/vehículo en ingresos y gastos vía `vehicle_id`; mantenimiento en `kilometrajes` (costo opcional) no consolida automáticamente a P&L; accidentes vía gastos clasificados o comentarios.

---

## D. Inventario de fórmulas actuales

| Nombre UI | Fórmula | Archivo / función | Fuentes |
|-----------|---------|-------------------|---------|
| Resultado neto global | Σ ingresos PEN − Σ gastos (RPC todos tipos) | `financialGlobalKpis.computeGlobalUtilidadPEN` | `ingresos`, RPC `get_gastos_financial_summary` |
| Utilidad real vehículo | Σ ingresos(veh) − Σ gastos(veh) con filtros exclusión | `utilidadReal.calcularUtilidadRealVehiculo` | Excluye `inversion_compra`, globales, financiero, personales, `caja negocio` texto |
| Utilidad operativa híbrida | mes ≤ corte: Σ `caja_negocio`; mes > corte: ing − gastos `operativo_vehiculo` + flota general | `utilidadOperativa.buildUtilidadOperativaMensual` | **`UTILIDAD_CALCULO_AUTOMATICO_ACTIVO = false`** → UI prioriza histórico según pantalla |
| Utilidad operativa (KPI clasificado) | ingresos − bucket `gastos_operativos` por `tipo_gasto` | `calculations.calculateFinancialKPIs` | Gastos sin tipo no entran buckets |
| Margen legacy vehículo | ing − gastosOperativosSolamente + descuentos | `calculations.calculateKPIs` | Descuentos sin BD |
| Rentabilidad reportes | ing − **todos** gastos vehículo | `calculateVehicleRentability` | Incluye CAPEX si está en vehículo |
| Margen % módulo utilidad | utilidad / ingresos × 100 | `utilidadModuloUi.margenPct` | Vista operativa vs global en misma pantalla |
| Promedio ingreso “diario” | total ingresos / días distintos con ingreso | `calculateKPIs` | No es calendario completo |
| Inversión con utilidad KPI | Σ gastos `inversion_compra` | RPC + `resolveInversionCompraKpi` | Distinto de utilidad operativa |
| Garantías | balance, required, pending | `garantiasCalc.ts` | No en ingresos/gastos |
| Préstamos saldo | tramos + cabecera | `prestamosFinancierosService` | Informativo; gastos financieros aparte en `gastos` |

**Documentación interna alineada:** `docs/diagnostico-utilidad-kpis.md`.

---

## E. Matriz de confiabilidad de indicadores

| Indicador | Estado | Notas |
|-----------|--------|-------|
| Utilidad diaria empresa | **Parcial** | Solo si hay ingresos ese día; promedio por día con ingreso ≠ utilidad diaria |
| Utilidad mensual/anual empresa | **Parcial** | Resultado neto vs utilidad real difieren; período depende de carga `full` gastos |
| Utilidad por vehículo | **Parcial** | Fuerte si `gastos` full + clasificación correcta; 4 293 gastos sin vehículo no asignados |
| Margen operativo / neto | **Parcial** | Varias definiciones coexisten |
| Flujo de caja real | **No disponible** | Sin cuentas bancarias conciliadas ni caja diaria única |
| ROI / TIR / XIRR | **No disponible** | Sin motor de flujos fechados ni API |
| Recuperación inversión | **Parcial** | `inversiones_generales_vehiculo` + `inversion_compra`; sin payback automático |
| Punto de equilibrio | **No disponible** | |
| Costo por día operativo | **Parcial** | Kilometrajes + gastos op.; downtime sin datos |
| Pérdida por inactividad | **Parcial** | UI disponibilidad explícita: no altera utilidad |
| Rentabilidad histórica flota | **Parcial** | Mezcla import Excel + registros |
| Rentabilidad proyectada | **No disponible** | |
| Deuda conductores (alquiler) | **No disponible** | `estado_pago` legacy; UI trata cobros confirmados |
| Conciliación caja | **Parcial** | `gastos_caja` + conciliación scripts SQL; no cerrada en producto |

---

## F. Brechas y riesgos (por criticidad)

### Crítico

1. **Múltiples definiciones de “utilidad”** en hub, resumen, vehículo, reportes → decisiones contradictorias.
2. **4 293 gastos sin `vehicle_id`** distorsionan rentabilidad por unidad y asignación de costos de flota.
3. **Gastos bootstrap `recent`** puede subcontar histórico hasta `reloadGastosFull` (documentado en `auditUtilidadVehiculos.ts`).
4. **Resultado neto mezcla OPEX, CAPEX, financiamiento** — no equivale a “ganancia operativa”.

### Alto

5. **`caja_negocio_vehiculo` vs `gastos`:** riesgo de doble lectura mental si se suman ambos.
6. **Descuentos no persistidos** — rebajes reales pueden estar solo como gastos/ingresos mal clasificados.
7. **Garantías aisladas** — flujo económico real no en P&L.
8. **`vehiculos.id` como número de unidad** — brecha secuencia (96 IDs faltantes); confusión operativa.

### Medio

9. **`inversiones_vehiculo` (82) vs flota (101)** — vehículos nuevos sin ficha inversión completa.
10. **`unidades` (82) desincronizado** con altas solo en `vehiculos`.
11. **Impuestos/seguro** en ficha inversión USD, no en flujo de resultados.
12. **Préstamos** no generan gastos automáticos; intereses deben estar en `gastos` manualmente.

### Bajo

13. Metas / logros no financieros.
14. IA clasificación — calidad de `tipo_gasto` afecta KPIs.

---

## G. Preguntas para el propietario

1. ¿Cuál es la **definición oficial** de ganancia: operativa (solo OPEX vehículo), EBITDA simplificado, o resultado después de préstamos e inversión?
2. ¿Fecha de **corte** definitiva del Excel `caja_negocio_vehiculo` y se confía solo en `ingresos`/`gastos` desde entonces?
3. ¿Cómo se deben **prorratear** los 4 293 gastos sin vehículo (admin, flota, socios)?
4. ¿Los **rebajes** al conductor van como gasto, ingreso negativo o tabla `descuentos`?
5. ¿Las **garantías retenidas** deben aparecer en flujo de caja o solo control de conductor?
6. ¿Capital invertido por vehículo es **`inversiones_generales_vehiculo`**, suma `inversion_compra`, o ambos sin duplicar?
7. ¿Se requiere **conciliación bancaria** (Yape/plin/cuentas) — usar `payment_accounts`?
8. ¿Impuestos y depreciación vehicular son relevantes para decisiones o solo flujo de caja?

---

## H. Propuesta preliminar — arquitectura motor financiero

Capas sugeridas (sin implementar en B00):

1. **Capa canónica (ledger):** movimientos normalizados `{fecha, monto_pen, vehiculo_id?, categoria_financiera, origen_tabla, origen_id}` derivados de ingresos/gastos (lectura materializada o vista).
2. **Capa semántica:** diccionario único `GANANCIA_OPERATIVA`, `RESULTADO_NETO`, `FLUJO_CAJA`, `CAPEX`, `FINANCIERO` con reglas versionadas.
3. **Capa agregación:** jobs/RPC por día, mes, año, vehículo; tests contra fixtures del tenant.
4. **Capa inversión:** tabla de flujos para ROI/TIR desde compra + utilidad acumulada.
5. **Capa presentación:** un solo hub KPI con etiquetas legales y trazabilidad (clic → movimientos).

---

## I. Roadmap incremental (propuesta)

| Fase | Entregable | Dependencia |
|------|------------|-------------|
| **B01** | Documento de definiciones financieras firmado + matriz categorías | Respuestas sección G |
| **B02** | Unificación KPI UI (una utilidad operativa, un resultado neto) | B01 |
| **B03** | Asignación gastos sin vehículo + reglas prorrateo | B01 |
| **B04** | Persistencia descuentos o política explícita | B01 |
| **B05** | Vistas/RPC agregados período + tests consistencia | B02 |
| **B06** | Motor ROI / payback por vehículo | B05 + capital definido |
| **B07** | TIR/XIRR y flujo de caja con cuentas pago | B05 + conciliación |
| **B08** | Downtime + costo oportunidad | datos operativos |

**No iniciar B01 sin autorización explícita del propietario.**

---

## J. Bitácora maestra — CP-001

| Campo | Valor |
|-------|-------|
| ID | LA-MONEDA-FI-CP-001 |
| Fase | B00 — Auditoría integral |
| Inicio iniciativa | LA-MONEDA-FINANCIAL-INTELLIGENCE-01 |
| Decisiones | (1) Auditoría sin tocar prod schema. (2) Evidencia en JSON agregado sin PII. (3) Script auxiliar solo lectura: `scripts/audit_fi_b00_aggregate_readonly.mjs`. |
| Próximo checkpoint | ~~LA-MONEDA-FI-CP-002~~ **cerrado** — ver [B01](LA-MONEDA-FINANCIAL-INTELLIGENCE-B01.md) |
| Historial | CP-001 (B00). CP-002 (B01 certificación datos, Addendum 002, 2025-11-30). |

---

## Anexo — Auditoría financiera por categoría

Leyenda: **Existe** | Ubicación | Vehículo | En cálculos | Gaps |

| Categoría | Existe | Dónde | Relación vehículo | En fórmulas | Inconsistencias |
|-----------|--------|-------|-------------------|-------------|-----------------|
| Ingresos alquiler | Sí | `ingresos` | `vehicle_id` obligatorio en práctica (0 null) | Utilidad real, resultado neto | USD requiere tipo cambio |
| Cobros efectivos | Parcial | `metodo_pago`, accounts | Por ingreso | No concilia caja | Sin control cobro pendiente robusto |
| Deuda conductores | No | — | — | — | Garantías separadas; no CXC alquiler |
| CXC/CXP | No formal | — | — | — | |
| Gastos directos/indirectos | Sí | `gastos.tipo_gasto` | Op. vehículo vs global | Buckets RPC | 0 `pendiente_revision` hoy |
| Mantenimiento | Sí | `kilometrajes`, gastos op. | vehicle_id | Manual en gastos | Taller histórico local eliminado |
| Accidentes/reparaciones | Sí | gastos + comentarios | vehicle_id | Si clasificado op. | |
| Garantías | Sí | módulo garantías | conductor | **Fuera P&L** | Por diseño |
| Seguros | Parcial | `inversiones_generales.seguro_usd` | por vehiculo_numero | No P&L auto | |
| Inversiones | Sí | inversiones_* + `inversion_compra` | Sí / opcional | KPI inversión utilidad | Riesgo doble conteo conceptual |
| Compra/venta vehículo | Parcial | inversiones, gastos compra activo | Sí | Excluido utilidad real | Sin venta modelada |
| Financiamiento | Sí | `prestamos_financieros`, gastos financiero | Parcial | Resultado neto | No amortización automática |
| Depreciación | No | — | — | — | UI declara explícito |
| Gastos admin | Sí | tipo admin/planilla | Sin vehículo común | Resultado neto | |
| Impuestos | Parcial | campos ficha vehículo | — | No | |
| Disponibilidad | Sí (módulo) | `vehicle_downtime` | vehicle_id | No en utilidad | 0 registros |
| Aportes/retiros | Sí | `aportes_accionistas` | empresa | Resumen complementario | No capitalización auto |
| Conciliación caja | Parcial | `gastos_caja`, scripts SQL | — | Paralelo | |

---

*Fin B00 — LA-MONEDA-FI-CP-001*