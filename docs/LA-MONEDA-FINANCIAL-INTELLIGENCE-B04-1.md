# LA-MONEDA-FINANCIAL-INTELLIGENCE-01 — B04.1 Finalización de caja y preparación B05

**Checkpoint:** `LA-MONEDA-FI-CP-004A`  
**Continuidad:** CP-001…004, RESUME-01, LOANS-CP-003 preservados. **HEAD `main`:** `abef4d9`. **Baseline auditorías:** `70b7eb7`.

**Estado CP-004:** implementación local B03+B04 aceptada; CP-004A certifica cobertura del ledger y cierre B04.1 (sin CP-005 / sin implementar B05).

---

## T01 — Matriz de cobertura del ledger (`cashFlowEngine`)

Evidencia de efectivo = registro en `ingresos` / `gastos` / `aportes_accionistas` con fecha ≥ apertura.  
**No** se leen `prestamos_financieros`, `prestamos_tramos`, totales «pagado est.» ni `driver_guarantee_movements` (evita doble contabilización con módulos paralelos).

| Movimiento | Fuente canónica | Fecha | Moneda | Evidencia efectivo | Doble cont. | Estado |
|------------|-----------------|-------|--------|-------------------|-------------|--------|
| Préstamo recibido (desembolso) | `ingresos` (p. ej. EXTRAORDINARIO) o `aportes` si aplica | `fecha` / `fecha_aporte` | PEN/USD en fila | Solo si registrado en ledger | Si también en módulo Préstamos sin reflejo único → **riesgo** | **REVIEW** — no hay automático desde `prestamos_financieros` |
| Intereses pagados | `gastos` → `financiero` → `financiero_prestamo` | `fecha` | PEN/USD | Gasto registrado | Bajo si no duplicar cuota estimada del módulo | **PASS** |
| Devolución de capital | `gastos` `financiero_prestamo` o amortización manual en gastos | `fecha` | PEN/USD | Gasto explícito | Con tramos de préstamo sin gasto → **BLOCKED** en caja | **REVIEW** |
| Aportes externos | `aportes_accionistas` tipo aporte | `fecha_aporte` | `moneda` | Tabla aportes | Bajo | **PASS** |
| Retiros propietario | `aportes_accionistas` `retiro_accionista` | `fecha_aporte` | `moneda` | `aporteMontoNeto` negativo | Bajo | **PASS** |
| Compra de activos / reinversión | `gastos` `inversion` → `inversion_compra` | `fecha` | PEN/USD | Salida caja | No utilidad operativa (correcto) | **PASS** |
| Transferencias internas | Pares ingreso+gasto (heurística) | misma `fecha` | — | **No** deben alterar caja neta | **REVIEW** si solo una pierna o sin par | **REVIEW** + advertencia en UI |
| Ingresos extraordinarios | `ingresos` EXTRAORDINARIO / `esExtraordinario` | `fecha` | PEN/USD | Cobro registrado | Bajo | **PASS** |
| Garantía recibida | `ingresos` tipo GARANTÍAS | `fecha` | PEN/USD | Entrada caja **restringida** | Módulo Operaciones si además se ingresa igual → **REVIEW** | **PASS** (B04.1) + no certifica disponible libre |
| Garantía devuelta | `gastos` motivo/subtipo devolución garantía | `fecha` | PEN/USD | Salida caja | Bajo | **PASS** (heurística texto) |
| Garantía ejecutada / deducción | `driver_guarantee_movements` o gasto operativo | — | — | Sin puente automático al motor | Posible solo en utilidad operativa | **BLOCKED** en caja hasta registro gasto/ingreso |
| Garantía pendiente (240 PEN DEC-011) | `ingresos` GARANTÍAS | histórico | PEN | Efectivo restringido; **no** reclasificado | — | **REVIEW** + `disponibleNoCertificado` |

**Corrección mínima aplicada (B04.1):** flujo de garantías recibidas/devueltas en `cashFlowEngine`; conciliación PEN/USD en UI; SQL consolidado; pruebas ampliadas.

---

## T02 — Conciliación multimoneda

| Requisito | Estado |
|-----------|--------|
| Apertura PEN/USD | **PASS** (`empresa_cash_settings` + formulario) |
| Saldo esperado por moneda | **PASS** (motor dual) |
| Declarado / diferencia / reservas por moneda | **PASS** (UI + filas `cash_reconciliations.currency`) |
| Historial por moneda | **PASS** (columna Moneda) |
| Sin sumar PEN+USD | **PASS** |
| Sin API FX | **PASS** |

Migración autorizable: `supabase/migration_cash_flow_b04_1_consolidated.sql`.

---

## T03 — Garantías

- **Recibida:** suma a `garantiasRecibidas` y a saldo esperado; no a cobros operativos.
- **Devuelta:** `isGarantiaDevolucionGasto` → reduce caja.
- **Ejecutada:** sin automatismo (requiere gasto/ingreso en ledger o futuro enlace a `guarantee_movements`).
- **Pendiente:** bandera `disponibleNoCertificado`; mensaje DEC-011; **sin** reclasificar 240 PEN.

`suggestedDisponibleLibre()` orienta disponible tras garantías retenidas (no sustituye reservas declaradas).

---

## T04 — Validación migraciones (estática)

| Criterio | Consolidado B04.1 |
|----------|-------------------|
| RLS + tenant | **PASS** (patrón `current_user_empresa_id`) |
| Escritura | admin, socio, contador |
| FK `empresas` | **PASS** |
| Auditoría apertura | `empresa_cash_settings_audit` |
| Conciliaciones duplicadas | **Permitidas** (historial); índice por periodo/moneda; sin UNIQUE que impida re-cierres |
| Precisión | `numeric(19,4)` |
| Idempotencia | `IF NOT EXISTS` |
| Rollback | `rollback_cash_flow_b04_1_consolidated.sql` — elimina 3 tablas + función |
| Riesgo rollback | Pérdida de aperturas y cierres guardados en esas tablas (no toca ingresos/gastos) |

`migration_cash_flow_b03.sql` marcado **deprecado** → usar consolidado.

---

## T05 — Pruebas ligeras

```text
node scripts/cash_flow_engine_test.mjs
cash_flow_engine_test: 15 passed, 0 failed
```

Casos previos conservados + préstamo vía ingreso registrado, garantía recibida/devuelta, USD separado, transferencia interna bruta, inversión, intereses sin principal.

---

## T06 — Matriz preparación B05 (ROI/TIR) — sin implementar

| Indicador | Fuentes disponibles | Viabilidad | Falta información |
|-----------|---------------------|------------|-------------------|
| ROI empresarial | ingresos, gastos canónicos, B02 cascada | **Parcial** | Valorización activos, duplicados ~426k |
| ROI capital propio | `aportes_accionistas`, retiros | **Parcial** | Serie completa aportes PEN/USD sin mezcla |
| TIR negocio | Flujos efectivos históricos por motor caja | **Parcial** | Desembolsos préstamo no automáticos; inversiones sin fecha salida |
| TIR propietario | Aportes/retiros fechados | **Condicional** | Política de dividendos vs retiros |
| TIR proyectada | — | **BLOCKED** | Proyecciones no autorizadas; no TIR ficticia |

**Fuentes B05 (referencia, sin nuevo escaneo):**

- Aportes/retiros: `aportes_accionistas` (B01).
- Activos: `inversion_compra` + `inversiones_generales_vehiculo` (B02: gaps vehicle_id).
- Deuda: `prestamos_financieros` + gastos `financiero_prestamo` (devengo ≠ efectivo).
- Flujos efectivos: motor B04.1.

---

## T07 — Inventario de cambios B04.1

**Modificados**

- `src/utils/cashFlowEngine.ts` — garantías, transferencias, `suggestedDisponibleLibre`
- `src/pages/Finanzas/Caja.tsx` — conciliación USD, historial multimoneda, UX garantías
- `scripts/cash_flow_engine_test.mjs`
- `supabase/migration_cash_flow_b03.sql` (aviso deprecación)

**Nuevos**

- `supabase/migration_cash_flow_b04_1_consolidated.sql`
- `supabase/rollback_cash_flow_b04_1_consolidated.sql`
- `docs/LA-MONEDA-FINANCIAL-INTELLIGENCE-B04-1.md`

---

## Git, almacenamiento, roadmap

| Item | Valor |
|------|--------|
| `main` HEAD | `abef4d9` |
| B04.1 cambios | Sin commit (instrucción) |
| Worktree préstamos | No interferido |
| Disco C: | ~9.60 GB |

| Checkpoint | Estado |
|------------|--------|
| FI-CP-004A | **Emitido** (certificación ledger + B04.1 local) |
| FI-CP-005 | Reservado para **implementación B05** |

**Certificación:** CP-004A cubre lógica local y pruebas ligeras. **No** certifica producción, migración aplicada ni cobertura completa de desembolsos/capital solo en módulo Préstamos.