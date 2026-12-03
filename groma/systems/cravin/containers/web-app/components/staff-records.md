---
type: C4 Component
title: Staff records
status: stable
groma:
  id: staff-records
  parent: web-app
  code:
    - scanner: react
      file: app/admin/staff/page.tsx
    - scanner: typescript
      file: app/admin/staff/page.tsx
    - scanner: react
      file: app/admin/staff/[id]/page.tsx
    - scanner: typescript
      file: app/admin/staff/[id]/page.tsx
    - scanner: react
      file: app/admin/staff/[id]/edit/page.tsx
    - scanner: typescript
      file: app/admin/staff/[id]/edit/page.tsx
    - scanner: react
      file: app/admin/staff/StaffForm.tsx
    - scanner: typescript
      file: app/admin/staff/StaffForm.tsx
      symbol: StaffForm
    - scanner: typescript
      file: app/admin/staff/actions.ts
    - scanner: react
      file: app/admin/staff/DocumentManager.tsx
    - scanner: typescript
      file: app/admin/staff/DocumentManager.tsx
      symbol: DocumentManager
    - scanner: react
      file: app/admin/staff/DeleteStaffButton.tsx
    - scanner: typescript
      file: app/admin/staff/DeleteStaffButton.tsx
      symbol: DeleteStaffButton
    - scanner: react
      file: app/admin/staff/DiscardDraftButton.tsx
    - scanner: typescript
      file: app/admin/staff/DiscardDraftButton.tsx
      symbol: DiscardDraftButton
    - scanner: typescript
      file: lib/staff-data.ts
    - scanner: typescript
      file: lib/staff-titles.ts
      symbol: canonicalJobTitle
  technology: React
description: Employee profiles, documents and titles.
---

HR keeps each employee's details, locations, emergency contact and documents here. Uploaded documents can be read by Document reader to fill in the form.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/staff/page.tsx](../../../../../../app/admin/staff/page.tsx) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Saves staff records | Staff connection |
| [app/admin/staff/actions.ts](../../../../../../app/admin/staff/actions.ts) | [lib/parse-document.ts](../../../../../../lib/parse-document.ts) | Reads a document | Import |
