---
id: task-2
title: Logger utility
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 16:57'
labels:
  - foundation
  - mvp
dependencies: []
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create a consistent logging utility that integrates with GitHub Actions core logging. Provides structured output for provision and deploy operations.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Integrates with @actions/core for GitHub Actions output
- [x] #2 Supports info, warning, error, and debug log levels
- [x] #3 Never logs secrets or tokens (masks sensitive values)
- [x] #4 Groups related log messages for better readability
- [x] #5 Exports factory function following project code style
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented at `src/utils/logger.ts`:

- **Factory function**: `createLogger(options?)` returns `Logger` interface
- **Log levels**: debug, info, warning/warn, error, plus success and step helpers
- **Secret masking**: Defense-in-depth with `core.setSecret()` AND application-level sanitization in all log methods. Multi-line secrets (SSH keys) are also handled.
- **Grouping**: `group(name, fn)` wraps `core.group()` for collapsible sections
- **Environment-aware**: Uses colors/timestamps locally, clean output in GitHub Actions
- **Default export**: `logger` singleton for simple use cases
<!-- SECTION:NOTES:END -->
