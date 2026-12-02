# Guía del propietario — Inteligencia financiera (FI)

## 1. Apertura de caja

**Finanzas → Caja y conciliación** (o enlace desde Resumen).  
Indique **fecha de apertura** y **saldo real** PEN/USD. Sin esto el saldo esperado queda pendiente (no se muestra cero ficticio).

*Requiere migración `migration_cash_flow_b04_1_consolidated.sql` en staging.*

## 2. Flujo de caja

Misma vista. Elija día, mes, año o rango. Revise cobros operativos, extraordinarios, inversión y financiación.

## 3. Conciliación PEN/USD

Al cierre, ingrese saldo **declarado**, reservas y fondos restringidos por moneda. La **diferencia** se conserva; no ajusta movimientos históricos.

## 4. Dinero disponible

Tras conciliación: columna *disponible*. Con garantías pendientes, use la sugerencia de Caja y no la trate como definitiva.

## 5. Capital e inversiones

- **Aportes:** Finanzas → Financiamiento → Aportes.  
- **Inversiones:** Finanzas → Inversiones (generales + gastos `inversion_compra`).  
- **Cuadro ejecutivo** en Resumen enlaza a cada detalle.

## 6. Valoración terminal (TIR histórica)

**Finanzas → Rentabilidad empresarial.** Guarde valor a fecha de corte (**declarado por usted**, no certificado de mercado).

*Requiere migración `migration_roi_b05.sql`.*

## 7. ROI y TIR

Misma vista Rentabilidad. Estados: disponible, estimado, condicional, sin datos, no calculable. Si falta valor terminal o hay bloqueos de caja, la TIR no se certifica.

## 8. Préstamos

**Finanzas → Préstamos / Financiamiento.** Capital pendiente y cuotas son **referencia del módulo**; los pagos efectivos deben estar en **Gastos** (`financiero`) para caja.

**Desembolso recibido:** cree un **Ingreso** con la misma fecha y monto que el tramo de capital (el sistema detecta el vínculo y no duplica).

**Devolución de capital:** cree un **Gasto financiero** con la misma fecha y monto. Si falta el par, Caja mostrará aviso y el saldo no se certifica.

## Disponibilidad inmediata vs configuración

| Función | Sin migración BD | Con migración + datos |
|---------|------------------|------------------------|
| Resumen ejecutivo (periodo) | Sí (cascada existente) | — |
| Saldo esperado caja | Memoria (si apertura en BD) | Completo |
| Conciliación persistente | No | Sí |
| Valor terminal persistente | No | Sí |
| TIR certificada | Condicional | Condicional (requiere flujos + terminal) |