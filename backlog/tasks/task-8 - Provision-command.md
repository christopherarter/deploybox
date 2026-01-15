---
id: task-8
title: Provision command
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 19:09'
labels:
  - command
  - mvp
dependencies:
  - task-1
  - task-3
  - task-5
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the server provisioning logic that creates a new VPS, installs Docker, and configures it for Laravel deployments. Uses Hetzner labels for state tracking and transactional provisioning with automatic rollback on failure.

## State Management Approach

**Hetzner Labels (Option 1):**
All created resources are tagged with labels:
```
deploybox: "true"
deploybox-app: "{app-name}"
deploybox-created: "{ISO timestamp}"
```

This enables:
- Reliable resource discovery by querying labels
- Safe cleanup (delete where deploybox=true AND deploybox-app=X)
- Clear audit trail of what DeployBox created vs user-created resources

**Transactional Provisioning (Option 3):**
Wrap all resource creation in cleanup-on-failure:
- Track each created resource ID as we go
- On any failure, rollback by deleting all tracked resources
- Prevents orphaned servers/SSH keys from partial failures
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Validates deploybox.yml configuration
- [x] #2 Creates SSH key with deploybox labels (deploybox=true, deploybox-app={name})
- [x] #3 Creates server with deploybox labels for state tracking
- [x] #4 Queries existing resources by label (not by name) for idempotency
- [x] #5 Implements transactional provisioning - tracks created resources
- [x] #6 On failure, automatically cleans up any partially-created resources (rollback)
- [x] #7 Waits for server to be ready and SSH accessible
- [x] #8 Runs setup script: updates packages, installs Docker + Compose
- [x] #9 Configures firewall (ufw: ports 22, 80, 443 only)

- [x] #10 Creates deploy user with SSH key
- [x] #11 Outputs server IP for storage in GitHub vars
- [x] #12 Safe to re-run without creating duplicates or orphaned resources
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Implementation Summary

Completely rewrote `src/commands/provision.ts` with all acceptance criteria met:

### Key Features Implemented:

**1. SSH Key Generation (sshpk library)**
- Added `sshpk` dependency for proper PEM → OpenSSH format conversion
- 4096-bit RSA keys with app name in comment

**2. Label-Based Idempotency**
- All resources tagged with: `deploybox=true`, `deploybox-app={name}`, `deploybox-created={timestamp}`
- Queries via `listServers({ labels })` and `listSSHKeys({ labels })` instead of by name
- Safe to re-run without creating duplicates

**3. Transactional Provisioning with Rollback**
- `ProvisionedResources` interface tracks created resource IDs
- `rollback()` function deletes in reverse order (server first, then SSH key)
- Automatic cleanup on any failure

**4. Orphaned Resource Cleanup**
- Detects mismatched state (server without key, key without server)
- Automatically cleans up orphans before re-provisioning

**5. SSH Connection Retry**
- 12 retry attempts with 5-second delays (60 seconds total)
- Handles transient connection failures gracefully

### Files Changed:
- `package.json` - Added sshpk dependency
- `src/providers/types.ts` - Added `ListSSHKeysOptions`, labels to SSHKey
- `src/providers/hetzner.ts` - Updated listSSHKeys with label filtering
- `src/commands/provision.ts` - Complete rewrite
- `tests/provision.test.ts` - New 22 unit tests

### Test Results:
- All 209 tests pass
- TypeScript and lint checks pass
<!-- SECTION:NOTES:END -->
