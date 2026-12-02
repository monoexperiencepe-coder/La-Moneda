# LA-MONEDA-FINANCIAL-INTELLIGENCE-RESUME-01

**Fecha recuperación:** 2026-12-02  
**Checkpoint vigente:** `LA-MONEDA-FI-CP-003` (B02 completado — **sin avance a CP-004** hasta fase sustantiva)  
**Baseline histórico referencia:** `main` @ `70b7eb7`  
**Estado B03:** **READY FOR AUTHORIZATION** (plan mínimo listo; **sin implementación**)

---

## T01 — Recuperación de continuidad

### Workspace y Git

| Ítem | Estado |
|------|--------|
| Workspace | `c:\LA MONEDA` |
| Rama activa | `main` @ `70b7eb7` (alineado con `origin/main`) |
| Cambios locales | `scripts/audit_vehicle_ids_output.json`, `supabase/.temp/cli-latest` |
| Untracked (FI + recuperación) | Informes B00–B02, `docs/audit-artifacts/*`, scripts `audit_fi_*`, `docs/DISK-RECOVERY-01.md`, `scripts/disk_recovery_02_sqlite_audit_readonly.py` |
| Integridad checkpoints | **OK** — artefactos CP-001…003 presentes en `docs/` |
| `git fsck` (previo DISK-RECOVERY) | Sin daño reportado |

### Disco

| Métrica | Valor (2026-12-02) |
|---------|-------------------|
| Libre en `C:` | **~9,6 GB** (`Free` ≈ 10 306 203 648 B) |
| Recuperación previa | Ver [DISK-RECOVERY-01.md](DISK-RECOVERY-01.md) (~3,9 GB cachés regenerables) |
| Riesgo | `state.vscdb` ~36 GB (Cursor); no tocar sin respaldo |

### Desarrollo paralelo préstamos

| Ítem | Valor |
|------|-------|
| Worktree | `C:/LA-MONEDA-loans-upgrade` |
| Rama | `feature/loans-upgrade-01` @ **`7bb8ded`** (adelantada vs main; LOANS-UPGRADE-01) |
| Interferencia FI | **Ninguna** en esta sesión |

---

## T02 — Hallazgos consolidados (sin re-auditoría)

Recuperados de B01/B02 y artefactos — **no modificar producción**.

| Tema | Valor / estado |
|------|----------------|
| Cobertura datos | 16 601 gastos; 4 573 ingresos |
| Clasificación canónica | **PASS** (0 `pendiente_revision`) |
| RPC vs escaneo gastos | **Δ 0** |
| Resultado neto histórico | **533 833,11 PEN** |
| Duplicados heurísticos | **507** grupos, **1 552** filas, ~648 670 PEN bruto |
| Excedente CONFIRMED (auditoría) | **426 035 PEN** — **validación manual pendiente** |
| Operativo sin vehículo | **104** filas / **28 297 PEN** |
| Inversión sin vehículo | **80** / ~**751 794 PEN** (mayoría legítima) |
| Ingreso GARANTÍAS | **240 PEN** — reclasificación propuesta |
| Contrato financiero | [B02 §B02.5](LA-MONEDA-FINANCIAL-INTELLIGENCE-B02.md) + `businessResult.ts` |

**Pendientes abiertos desde CP-002/003:** duplicados `financiero_prestamo` (~301k excedente), simulación neto hasta ~960k **solo si** se confirman duplicados, correcciones FI-B02-C001…C005 sin ejecutar.

---

## T03 — Requerimientos del propietario (mapeo)

| Necesidad | Fuente actual | B03 propuesto |
|-----------|---------------|---------------|
| Capital invertido | `inversiones_generales_vehiculo`, `inversion_compra`, aportes | Panel capital (lectura); **sin** mezclar con OPEX |
| Ingresos diario/mes/año | `ingresos` + agregación cliente | RPC/vista por rango + caché en UI |
| Resultado operativo / negocio / post financiero | `buildCascadaFinanciera` | **Exponer** en UI Caja/Resumen (fórmulas existentes) |
| Flujo de caja | Parcial (`metodo_pago`, `payment_accounts`) | **Motor nuevo** desde fecha apertura |
| Saldo inicial editable | No existe | Tabla `cash_opening` |
| Saldo final / disponible | No existe | Cálculo: apertura + Σ movimientos efectivos ± ajustes |
| Conciliación sin docs obligatorios | No existe | Flags manuales por movimiento/cuenta |
| ROI / TIR | **BLOCKED** histórico | **Fase separada** (B05+); no bloquear caja |

### Reglas preservadas

1. Inversiones **no** son gastos operativos (canon + utilidad real).  
2. Reinversión (`inversion_compra`) **≠** aporte externo (`aportes_accionistas`).  
3. Cuotas ordinarias préstamo = **intereses**; capital en módulo préstamos.  
4. Intereses **estimados** en UI préstamos **≠** pagos efectivos en `gastos` (validar por `gastos.financiero_prestamo`).

---

## T04 — B03 alcance mínimo (+ relación B04)

### Objetivo B03

**Control de caja empresarial desde fecha de apertura**, desacoplado de sanear historia (duplicados, ROI, TIR).

### ¿B03 + B04 en un solo bloque de implementación?

| Bloque | Contenido | ¿Junto? |
|--------|-----------|---------|
| **B03** | Caja: apertura, movimientos, conciliación, flujos op/inv/fin | **Sí** |
| **B04** | Etiquetado KPI único (cascada vs utilidad real) | **Parcial** — solo **textos y filas** en Resumen/Caja reutilizando `businessResult.ts` (**sin cambiar números** de fórmulas) |

Recomendación: **un PR** con (A) backend caja + (B) pantalla Finanzas → Caja + (C) etiquetas cascada alineadas al contrato B02. **No** incluir limpieza duplicados ni ROI/TIR.

### Componentes estrictamente necesarios

| Capa | Crear | Modificar | Migración |
|------|-------|-----------|-----------|
| BD | `empresa_cash_settings` (fecha apertura, saldo PEN, notas) | — | **Sí** (1 SQL, RLS) |
| BD | `cash_reconciliation_marks` (movimiento ref, status, nota) | — | **Sí** (opcional fase 3) |
| BD | Vista/RPC `get_cash_ledger` desde `ingresos`/`gastos` `fecha >= apertura` | — | **Sí** |
| BD | — | — | **No** tocar `ingresos`/`gastos` schema salvo índices |
| Servicio | `cashLedgerService.ts`, `cashSettingsService.ts` | — | No |
| Cálculo | `cashFlowEngine.ts` (derivar signo, bucket: operativo/inversión/financiero/excluido) | Reutilizar `canonicalTipoGasto` / RPC | No |
| UI | `pages/Finanzas/Caja.tsx` (o subruta Resumen) | `FinanzasHub.tsx`, rutas `App.tsx` | No |
| UI | — | `Resumen.tsx` (solo labels cascada, sin cambio de cálculo) | No |
| Excluir doble conteo | — | Lógica explícita: **no** sumar `gastos_caja`, `caja_negocio_vehiculo` al ledger | No |

### Fórmulas caja propuestas (post-apertura)

```
saldo_inicial = empresa_cash_settings.opening_balance_pen
entradas_efectivas = Σ ingresos (fecha >= apertura) donde bucket ≠ 'excluido'
salidas_efectivas = Σ |gastos.monto| (fecha >= apertura) donde bucket ≠ 'excluido'
saldo_final_esperado = saldo_inicial + entradas_efectivas − salidas_efectivas
disponible = saldo_final_esperado − compromisos_manuales (opcional v1)

bucket operativo → flujo operativo (operativo_vehiculo, operativo_flota_general)
bucket inversion → flujo inversión (inversion_compra)
bucket financiero → flujo financiación (financiero_prestamo)
excluido histórico → gastos_caja, caja_negocio (solo lectura referencial)
```

### Decisiones que requieren autorización del propietario

| # | Decisión |
|---|----------|
| D1 | **Fecha de apertura** (sugerida B02: 2026-01-01) |
| D2 | **Saldo inicial PEN** (manual, una vez) |
| D3 | ¿Incluir ingresos extraordinarios en caja operativa o bucket aparte? |
| D4 | ¿Iniciar lote duplicados FI-B02-C001 (separado de B03)? |
| D5 | Aprobación tratar ingreso GARANTÍAS 240 PEN |
| D6 | ¿B04 etiquetas KPI en mismo deploy que B03? |

---

## T05 — Plan de implementación acelerado (estimación)

| Fase | Entregable | Esfuerzo | Riesgo |
|------|------------|----------|--------|
| 1 | Migración `empresa_cash_settings` + RLS | 0,5–1 d | Bajo |
| 2 | RPC/vista ledger + tests SQL readonly | 1–2 d | Medio (volumen 16k filas post-apertura solo) |
| 3 | Servicios + `cashFlowEngine.ts` | 1 d | Bajo |
| 4 | UI Caja + configuración apertura | 1,5–2 d | Bajo |
| 5 | Conciliación manual v1 (marcas) | 1 d | Bajo |
| 6 | Etiquetas cascada Resumen (B04 lite) | 0,5 d | Bajo |

**Total orientativo:** 5–7 días desarrollo (1 dev), sin ROI/TIR ni limpieza histórica.

### Pruebas ligeras (sin Playwright)

- Script readonly: Σ ledger vs Σ ingresos/gastos en rango apertura.
- Comparar saldo manual + movimientos vs cálculo UI.
- Permisos RLS rol contador.

### Infraestructura

**Costo adicional esperado: ~0** (mismas tablas Supabase; sin workers nuevos).

### Riesgos

| Riesgo | Mitigación |
|--------|------------|
| `payment_account_id` poco poblado en histórico | Conciliación por cuenta opcional; agrupar por método legacy |
| Usuario confunde caja con resultado neto | Contrato visible en UI |
| Duplicados post-apertura | Validación alta manual; no depende de B03 |
| Conflicto loans worktree | FI solo en `main`; sin tocar `prestamos*` |

---

## Bitácora acumulativa (actualización)

| Checkpoint | Fase | Fecha | Nota |
|------------|------|-------|------|
| LA-MONEDA-FI-CP-001 | B00 | 2025-11-30 | Auditoría integral |
| LA-MONEDA-FI-CP-002 | B01 | 2025-11-30 | Certificación 100% |
| LA-MONEDA-FI-CP-003 | B02 | 2025-11-30 | Duplicados, contrato, simulación |
| — | **RESUME-01** | **2026-12-02** | Recuperación post DISK-RECOVERY; B03 plan; **CP-003 vigente** |
| (reservado) | B03 implementación | Pendiente autorización | Caja + apertura |
| (reservado) | B04 / B05 | Pendiente | KPI labels / ROI-TIR |

### Roadmap acumulativo (sin borrar observaciones)

1. **CP-003 abierto:** duplicados 426k REVIEW, operativo sin vehículo, inv. sin vehículo, garantía 240.  
2. **Siguiente autorizado:** B03 caja (apertura + ledger).  
3. **Paralelo opcional:** lote duplicados por aprobación (no prerequisito caja).  
4. **Posterior:** ROI CONDITIONAL, TIR BLOCKED.  
5. **Loans:** LOANS-UPGRADE-01 en worktree separado.

---

## Declaración final

- **B03 está READY FOR AUTHORIZATION** con alcance mínimo definido arriba.  
- **No se inicia implementación** hasta autorización expresa del propietario (D1–D6).  
- **No se repitió** B00/B01/B02 ni se alteró producción.  
- **Checkpoint financiero permanece:** `LA-MONEDA-FI-CP-003`.

---

### Referencias obligatorias

- [B00](LA-MONEDA-FINANCIAL-INTELLIGENCE-B00.md) · [B01](LA-MONEDA-FINANCIAL-INTELLIGENCE-B01.md) · [B02](LA-MONEDA-FINANCIAL-INTELLIGENCE-B02.md)  
- [CP-003 investigation](audit-artifacts/LA-MONEDA-FI-CP-003-b02-investigation.json)  
- [Duplicados](audit-artifacts/LA-MONEDA-FI-CP-003-duplicate-matrix.json)  
- [DISK-RECOVERY-01](DISK-RECOVERY-01.md)