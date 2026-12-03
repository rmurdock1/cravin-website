---
type: C4 Component
title: Call intake
description: Turns catering call transcripts into draft requests.
status: draft
groma:
  id: call-intake
  parent: web-app
  draft: catering-phase-3
---

When a call on the Quo catering line ends, its transcript arrives by webhook. Claude drafts the order from our catering menu and fills empty customer fields; staff approve any change.

## Draft relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Call intake](call-intake.md "call-intake") | [Anthropic Claude](../../../../../externals/anthropic-claude.md "anthropic-claude") | Drafts the order | Claude API |
