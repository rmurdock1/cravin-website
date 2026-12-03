---
type: C4 Component
title: Document reader
status: stable
groma:
  id: document-reader
  parent: web-app
  code:
    - scanner: typescript
      file: lib/parse-document.ts
  technology: Anthropic Claude API
description: Uses Claude to read an uploaded staff document and fill in fields.
---

Sends an uploaded image or PDF to Claude and returns the details it found for staff to check before saving. Nothing is saved without a person.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/parse-document.ts](../../../../../../lib/parse-document.ts) | [Anthropic Claude](../../../../../externals/anthropic-claude.md "anthropic-claude") | Extracts fields | Claude API |
