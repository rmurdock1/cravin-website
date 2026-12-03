---
type: C4 Component
title: Job postings
status: stable
groma:
  id: job-postings
  parent: web-app
  code:
    - scanner: react
      file: app/admin/postings/page.tsx
    - scanner: typescript
      file: app/admin/postings/page.tsx
    - scanner: react
      file: app/admin/postings/new/page.tsx
    - scanner: typescript
      file: app/admin/postings/new/page.tsx
      symbol: NewPostingPage
    - scanner: react
      file: app/admin/postings/[id]/edit/page.tsx
    - scanner: typescript
      file: app/admin/postings/[id]/edit/page.tsx
      symbol: EditPostingPage
    - scanner: react
      file: app/admin/postings/loading.tsx
    - scanner: typescript
      file: app/admin/postings/loading.tsx
      symbol: Loading
    - scanner: react
      file: app/admin/postings/PostingForm.tsx
    - scanner: typescript
      file: app/admin/postings/PostingForm.tsx
      symbol: PostingForm
    - scanner: react
      file: app/admin/postings/PostingRow.tsx
    - scanner: typescript
      file: app/admin/postings/PostingRow.tsx
      symbol: PostingRow
    - scanner: typescript
      file: app/admin/postings/actions.ts
    - scanner: react
      file: app/admin/postings/TemplateForm.tsx
    - scanner: typescript
      file: app/admin/postings/TemplateForm.tsx
      symbol: TemplateForm
    - scanner: react
      file: app/admin/postings/TemplatePicker.tsx
    - scanner: typescript
      file: app/admin/postings/TemplatePicker.tsx
      symbol: TemplatePicker
    - scanner: react
      file: app/admin/postings/TemplateRow.tsx
    - scanner: typescript
      file: app/admin/postings/TemplateRow.tsx
      symbol: TemplateRow
    - scanner: react
      file: app/admin/postings/templates/[id]/edit/page.tsx
    - scanner: typescript
      file: app/admin/postings/templates/[id]/edit/page.tsx
      symbol: EditTemplatePage
    - scanner: typescript
      file: lib/job-postings.ts
    - scanner: react
      file: components/admin/BulletListInput.tsx
    - scanner: typescript
      file: components/admin/BulletListInput.tsx
      symbol: BulletListInput
  technology: React
description: Create and manage job postings and reusable templates.
---

HR managers write postings from templates and publish them to the careers page.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/postings/page.tsx](../../../../../../app/admin/postings/page.tsx) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Saves postings | Staff connection |
