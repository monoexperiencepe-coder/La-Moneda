# LA-MONEDA-FINANCIAL-INTELLIGENCE-01 — B05 ROI, TIR y capital empresarial

**Checkpoint:** `LA-MONEDA-FI-CP-005`  
**Continuidad:** CP-001…004A, RESUME-01, LOANS-CP-003. **HEAD `main`:** `abef4d9`.

---

## A. Implementación local

| Componente | Archivo |
|------------|---------|
| Motor XIRR/XNPV | `src/utils/xirrEngine.ts` |
| ROI / flujos negocio y propietario | `src/utils/roiCapitalIntelligence.ts` |
| Valor terminal (persistencia propuesta) | `src/services/roiValuationService.ts`, `supabase/migration_roi_b05.sql` |
| UI | `src/pages/Finanzas/RentabilidadEmpresarial.tsx` |
| Ruta | `/finanzas/rentabilidad` (guard `finanzas_inversiones`) |
| Enlaces | `Inversiones`, `Resumen` |

**Sin cambios:** `businessResult.ts`, módulo Préstamos (solo lectura opcional para aviso), motor `cashFlowEngine`.

---

## B. Contrato matemático (resumen)

| Indicador | Fórmula / método | Denominador | Nota |
|-----------|------------------|-------------|------|
| ROI capital aportado | `(terminal + retiros − aportes) / aportes` o proxy operativo | Σ aportes externos | **CONDITIONAL/ESTIMATED** sin valor terminal certificado |
| ROI capital invertido | `flujo operativo acum / Σ inversion_compra` | Inversión desembolsada | No anualizado |
| TIR negocio | XIRR: −inversiones, +flujos operativos mensuales, +terminal opcional | — | Excluye `financiero_prestamo` |
| TIR propietario | XIRR: −aportes, +retiros, +terminal declarado | — | No usa utilidades retenidas como distribución |
| TIR proyectada | — | — | **No implementada** (bloque UI explícito) |

**XNPV:** `Σ CF_i / (1+r)^((fecha_i−fecha_0)/365)`  
**XIRR:** bisección; falla sin cambio de signo, sin convergencia o múltiples raíces heurísticas.

---

## C. Estados de indicador

`AVAILABLE` | `ESTIMATED` | `CONDITIONAL` | `INSUFFICIENT_DATA` | `NOT_CALCULABLE` — mostrados en UI con motivo.

**Bloqueos B02/B04.1 respetados:** duplicados ~426k (aviso), préstamos solo módulo, garantía 240 PEN, sin FX entre monedas.

---

## D. Pruebas ligeras

```text
node scripts/xirr_engine_test.mjs        → 6/6
node scripts/roi_capital_engine_test.mjs → 4/4
node scripts/cash_flow_engine_test.mjs   → 15/15
```

---

## E. Migraciones (no producción)

- `supabase/migration_roi_b05.sql` — `empresa_roi_terminal_valuations`
- `supabase/rollback_roi_b05.sql`
- Compatible con `migration_cash_flow_b04_1_consolidated.sql`

---

## F. Certificación

| Ámbito | Estado |
|--------|--------|
| Matemática XIRR / ROI en cliente | **Verificada** (pruebas ligeras) |
| TIR histórica con datos reales tenant | **Condicional** — requiere valor terminal y flujos completos |
| Producción / BD | **No certificada** |

---

## G. Git y almacenamiento

| Item | Valor |
|------|--------|
| `main` | `abef4d9` |
| FI B05 | Sin commit |
| Disco C: | ~9.60 GB |

---

## H. Roadmap

| Checkpoint | Estado |
|------------|--------|
| FI-CP-005 | **Emitido** (B05 local) |
| B06 | Sin autorizar |

---

**Declaración CP-005:** motor y UI entregados localmente; indicadores se etiquetan según suficiencia de datos; no se presentan TIR ficticias cuando el solver falla.