---
id: task-5
title: Hetzner API client
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 18:18'
labels:
  - provider
  - mvp
dependencies:
  - task-4
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the Hetzner Cloud API client that provisions and manages VPS instances. This is the first (and MVP-only) cloud provider implementation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Implements Provider interface from types.ts
- [x] #2 Creates servers via Hetzner Cloud API v1
- [x] #3 Checks for existing servers by name tag before creating
- [x] #4 Waits for server to be ready before returning
- [x] #5 Handles API errors with clear messages
- [x] #6 Validates Hetzner token before making requests
- [x] #7 Integration tests against Hetzner (smallest server, cleanup after)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Implementation Summary

Fully implemented the Hetzner Cloud API client in `/Users/chrisarter/Documents/projects2/deploybox/src/providers/hetzner.ts`.

### Key Features

**CloudProvider Interface Implementation:**
- `createServer()` - Creates servers with automatic name collision detection
- `getServer()` / `getServerByName()` - Fetch servers by ID or name
- `listServers()` - Paginated server listing with label/status filtering
- `deleteServer()` - Delete servers by ID
- `waitForServerReady()` - Configurable polling with status callbacks and SSH ready delay
- `createSSHKey()` / `getSSHKey()` / `getSSHKeyByName()` / `listSSHKeys()` / `deleteSSHKey()` - Full SSH key CRUD

**Error Handling:**
- Comprehensive HTTP status to `ProviderErrorCode` mapping:
  - 401 → AUTHENTICATION_FAILED
  - 403 → AUTHORIZATION_FAILED
  - 404 → RESOURCE_NOT_FOUND
  - 409 → RESOURCE_ALREADY_EXISTS
  - 429 → RATE_LIMITED (with Retry-After extraction)
  - 5xx → PROVIDER_ERROR
  - Network errors → NETWORK_ERROR
- All methods return `ProviderResult<T>` for explicit error handling

**Token Validation:**
- `validateHetznerToken()` validates format (64 alphanumeric chars) and makes lightweight API call to verify

**Legacy Compatibility:**
- `createLegacyHetznerProvider()` wraps new provider for backwards compatibility with existing code

### Tests

Created comprehensive test suite in `/Users/chrisarter/Documents/projects2/deploybox/tests/hetzner.test.ts`:
- 24 unit tests (mocked fetch) covering factory, error mapping, input validation, response transformation
- 11 integration tests (require HETZNER_TOKEN env var) covering real API operations
- Full server lifecycle test (create/wait/delete) available but skipped by default

### Files Modified
- `src/providers/hetzner.ts` - Complete rewrite implementing CloudProvider
- `src/commands/provision.ts` - Updated to use new provider interface
- `tests/hetzner.test.ts` - New comprehensive test file
<!-- SECTION:NOTES:END -->
