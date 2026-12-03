---
type: C4 Actor
title: Customer
status: stable
groma:
  id: customer
---

Someone browsing the menu, ordering through Uber Eats or ezCater, asking for catering, or applying for a job.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Customer](customer.md "customer") | [app/page.tsx](../../app/page.tsx) | Browses menu and stores | HTTPS |
| [Customer](customer.md "customer") | [components/catering/CateringPageClient.tsx](../../components/catering/CateringPageClient.tsx) | Requests catering | HTTPS |
| [Customer](customer.md "customer") | [components/careers/CareersPageClient.tsx](../../components/careers/CareersPageClient.tsx) | Applies for a job | HTTPS |
| [Customer](customer.md "customer") | [Ordering partners](../externals/ordering-partners.md "ordering-partners") | Orders online | Uber Eats, ezCater |
