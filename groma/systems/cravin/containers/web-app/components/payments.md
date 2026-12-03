---
type: C4 Component
title: Payments
description: Invoices and payments, once the POS is chosen.
status: draft
groma:
  id: payments
  parent: web-app
  draft: catering-phase-3
---

Blocked on the Toast or Owner.com decision. Will cover invoices, deposits, tax-exempt customers and reading payment status into each request.

## Draft relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Payments](payments.md "payments") | [Point of sale](../../../../../externals/point-of-sale.md "point-of-sale") | Reads payment status | POS API |
