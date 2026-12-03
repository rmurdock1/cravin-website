---
type: C4 Component
title: Catering order page
status: stable
groma:
  id: catering-order-page
  parent: web-app
  code:
    - scanner: react
      file: app/catering/page.tsx
    - scanner: typescript
      file: app/catering/page.tsx
    - scanner: react
      file: components/catering/CateringPageClient.tsx
    - scanner: typescript
      file: components/catering/CateringPageClient.tsx
      symbol: CateringPageClient
    - scanner: typescript
      file: hooks/useCateringCart.ts
  technology: React
description: Where customers build a catering order or send a quick inquiry.
---

Shows the catering menu with sizes and prices, keeps a cart in the browser, and submits either the Build Your Order form or the Quick Inquiry form through Form submission. Prices shown here are rechecked on the server.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [components/catering/CateringPageClient.tsx](../../../../../../components/catering/CateringPageClient.tsx) | [lib/catering-data.ts](../../../../../../lib/catering-data.ts) | Shows menu prices | Import |
| [components/catering/CateringPageClient.tsx](../../../../../../components/catering/CateringPageClient.tsx) | [lib/netlify-forms.ts](../../../../../../lib/netlify-forms.ts) | Submits the form | Import |
