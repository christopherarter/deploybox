---
id: task-1
title: Config schema and parser
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 16:53'
labels:
  - foundation
  - mvp
dependencies: []
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the deploybox.yml configuration parser with Zod validation. This is the foundation for both provision and deploy commands - all user configuration flows through this module.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Zod schema validates all deploybox.yml fields (provider, server, stack, domain, deploy)
- [x] #2 Parser reads and validates YAML from project root
- [x] #3 Clear error messages when validation fails with actionable suggestions
- [x] #4 TypeScript types exported for use by other modules
- [x] #5 Unit tests cover valid configs, missing required fields, and invalid values
<!-- AC:END -->
