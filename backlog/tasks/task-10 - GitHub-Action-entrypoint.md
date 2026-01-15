---
id: task-10
title: GitHub Action entrypoint
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 19:58'
labels:
  - action
  - mvp
dependencies:
  - task-8
  - task-9
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the main action.yml definition and TypeScript entrypoint that ties everything together. This is what users reference when adding DeployBox to their workflows.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 action.yml defines inputs: command, hetzner_token, ssh_private_key, server_ip
- [x] #2 action.yml defines outputs: server_ip (from provision)
- [x] #3 index.ts parses inputs and routes to provision or deploy command
- [x] #4 Proper error handling with @actions/core.setFailed
- [x] #5 Secrets are masked in logs
- [x] #6 Works with both GitHub Actions and Gitea Actions
- [x] #7 README documents usage with example workflow
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Implementation Summary

### Changes Made:

**1. Secret Masking in `src/index.ts`**
- Added `maskSecrets()` function that runs BEFORE any logging
- Masks: `hetzner_token`, `ssh_private_key`, `app_key`, `db_password`
- Uses both `core.setSecret()` (GitHub/Gitea runner) and `logger.maskSecret()` (defense-in-depth)
- Also checks environment variables for alternative input methods

**2. Defense-in-Depth in `src/commands/deploy.ts`**
- Added additional masking of SSH private key in deploy command

**3. README.md Documentation**
- Quick start guide with `deploybox.yml` example
- GitHub Actions workflow examples (provision + deploy)
- Gitea Actions workflow examples (same syntax, different directory)
- Complete input/output reference table
- Configuration reference with all options
- Security notes
- Troubleshooting section

### Verification:
- All 317 tests pass
- TypeScript type checking passes
- Gitea Actions compatibility confirmed (same `@actions/core` API)
<!-- SECTION:NOTES:END -->
