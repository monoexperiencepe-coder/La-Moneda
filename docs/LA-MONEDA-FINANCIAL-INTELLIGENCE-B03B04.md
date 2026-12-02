# LA-MONEDA-FINANCIAL-INTELLIGENCE-01 — B03 + B04 (implementación local)

**Checkpoint:** `LA-MONEDA-FI-CP-004`  
**Continuidad:** acepta RESUME-01 / CP-003. Sin repetición de auditorías B00–B02.

## A. Resumen de implementación

| Área | Estado |
|------|--------|
| Motor `cashFlowEngine.ts` | Implementado (PEN/USD, apertura, periodos, arrastre mensual) |
| Servicios apertura / conciliación | Implementado (Supabase, pendiente migración en BD) |
| UI `Finanzas → Caja` | Implementado (apertura DEC-008, flujos, conciliación DEC-013) |
| Integración Resumen | Enlace mínimo (DEC-012: fórmulas cascada intactas) |
| Migraciones SQL | Propuestas, **no aplicadas a producción** |
| Pruebas ligeras | `scripts/cash_flow_engine_test.mjs` — 11/11 OK |
| ROI/TIR / saneamiento duplicados | Fuera de alcance (DEC-010) |

## B. Inventario de archivos (nuevos o tocados en B03+B04)

**Nuevos**

- `supabase/migration_cash_flow_b03.sql`
- `supabase/rollback_cash_flow_b03.sql`
- `src/utils/cashFlowEngine.ts`
- `src/services/cashSettingsService.ts`
- `src/services/cashReconciliationService.ts`
- `src/pages/Finanzas/Caja.tsx`
- `scripts/cash_flow_engine_test.mjs`
- `docs/LA-MONEDA-FINANCIAL-INTELLIGENCE-B03B04.md` (este archivo)

**Modificados (integración)**

- `src/App.tsx` — ruta `/finanzas/caja`
- `src/pages/Finanzas/FinanzasHub.tsx` — tarjeta Caja
- `src/pages/Finanzas/Resumen.tsx` — enlace a caja (sin cambio de KPIs)

## C. Fórmulas y fuentes verificadas

**Canónica (motor):**

```
Saldo final esperado =
  Apertura del periodo
  + cobros operativos − pagos operativos
  + cobros extraordinarios − otros pagos efectivos
  + flujo neto inversión + flujo neto financiación
```

**Fuentes efectivas**

| Flujo | Fuente | Clasificación |
|-------|--------|----------------|
| Cobros operativos | `ingresos` (RegistrosContext) | No EXTRAORDINARIO, no GARANTÍAS |
| Cobros extraordinarios | `ingresos` | `EXTRAORDINARIO` / `esExtraordinario` (DEC-009) |
| Pagos operativos | `gastos` | `operativo_vehiculo`, `operativo_flota_general` |
| Inversión | `gastos` | `inversion` → `inversion_compra` |
| Intereses / financiero | `gastos` | `financiero` → `financiero_prestamo` |
| Otros pagos | Resto de `tipo_gasto` canónico | admin, planilla, globales, etc. |
| Financiación (aportes/retiros) | `aportes_accionistas` | `aporteMontoNeto` |
| Apertura | `empresa_cash_settings` | DEC-008, editable |

**Excluido del ledger (B02, documentado):** tablas paralelas `gastos_caja`, `caja_negocio_vehiculo` — no se leen en el motor.

**No usado como prueba de efectivo:** `payment_accounts` (solo configuración de cobro).

**No usado:** intereses devengados del módulo Préstamos; movimientos con fecha &lt; apertura efectiva.

**Cuadro de Resumen:** `buildCascadaFinanciera` / `businessResult.ts` **sin cambios** (DEC-012).

## D. Migraciones (local, no producción)

1. Aplicar en entorno de desarrollo/staging: `supabase/migration_cash_flow_b03.sql`
2. Reversión: `supabase/rollback_cash_flow_b03.sql`
3. Tablas: `empresa_cash_settings`, `empresa_cash_settings_audit`, `cash_reconciliations`
4. RLS: patrón `is_active_user()` + roles `admin` | `socio` | `contador` para escritura

Sin la migración, la UI muestra aviso y permite **cálculo en memoria** si el usuario ya configuró apertura en BD anterior; guardar fallará hasta crear tablas.

## E. Evidencia de pruebas ligeras

```text
node scripts/cash_flow_engine_test.mjs
cash_flow_engine_test: 11 passed, 0 failed
```

Escenarios cubiertos: apertura vacía, cobro/pago, exclusión pre-apertura, inversión, interés préstamo, aporte/retiro, extraordinario, garantías, continuidad mensual, sin apertura, aritmética de diferencia de conciliación.

*Nota:* la réplica en `.mjs` debe mantenerse alineada con `cashFlowEngine.ts` ante cambios.

## F. Riesgos y limitaciones

1. **Desembolsos de préstamos** no se infieren del módulo Préstamos; solo entran vía `aportes_accionistas` o gastos/ingresos registrados explícitamente.
2. **Transferencias internas** entre cuentas no tienen libro aparte; si solo existen en tablas excluidas, no aparecen.
3. **Duplicados históricos (~426k PEN):** advertencia heurística en periodo; sin corrección automática (DEC-010).
4. **Conciliación USD:** cálculo dual en pantalla; cierre persistente solo PEN en esta iteración (extensible).
5. **Caja físico vs banco:** reservas/restringidos editables; sin obligación de documentos (DEC-013).
6. **Validación en producción:** requiere migración + smoke manual por el propietario; no certificada en prod en CP-004.

## G. Guía rápida para el propietario

1. Tras migración local, ir a **Finanzas → Caja y conciliación**.
2. Configurar **fecha de apertura** y **saldo inicial** (no hay cero ficticio hasta guardar).
3. Elegir periodo (día / mes / año / rango) y revisar flujos operativos, inversión y financiación.
4. Al cierre, ingresar **saldo real contado**, reservas y restricciones; **Registrar cierre** — la diferencia queda visible y en historial.
5. Desde **Resumen**, el enlace abre la misma vista sin alterar el cuadro de resultado del período.

## H. Git y worktree préstamos

| Repositorio | Rama / HEAD (HANDOFF CP-004) |
|-------------|------------------------------|
| `c:\LA MONEDA` | `main` @ **`abef4d9`** (LOANS-TOTALS-01 integrado; B03+B04 **sin commit**, preservado) |
| Baseline auditorías FI (B00–B02) | `70b7eb7` (referencia histórica) |
| Commits préstamos en `main` | `0be51f4` · `7bb8ded` · `061c5e0` · `aeed7a4` · `abef4d9` |

Integración préstamos **no** modifica el upgrade de préstamos en curso fuera de lo ya mergeado; **no** altera archivos B03+B04 locales.

**Préstamos vs caja:** intereses vía gastos `financiero_prestamo`; sin usar «total pagado est.» ni devengos del módulo Préstamos como efectivo.

Sin commit FI adicional, push, merge ni deploy (por instrucción).

## I. Almacenamiento

| Momento | Libre en C: |
|---------|-------------|
| Inicio sesión B03 | ~9.49 GB |
| HANDOFF LOANS-CP-003 | ~9.7 GB |

Política respetada: sin `npm install`, Playwright, builds repetidos ni E2E.

## J. Roadmap / bitácora (acumulativo)

| ID | Estado |
|----|--------|
| B00–B02 | Cerrado (CP-003) |
| B03 motor + apertura | CP-004 local |
| B04 conciliación + resumen link | CP-004 local |
| Migración prod + UAT propietario | Pendiente autorización |
| Tratamiento GARANTÍAS 240 PEN | Pendiente evidencia (DEC-011) |
| ROI/TIR | Fuera de bloque |
| Conciliación USD persistida | Mejora futura opcional |

---

**Certificación CP-004:** implementación y pruebas ligeras **locales** verificadas. Producción y persistencia en BD del cliente **no certificadas** hasta aplicar migración y validación manual.