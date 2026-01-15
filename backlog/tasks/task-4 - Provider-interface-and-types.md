---
id: task-4
title: Provider interface and types
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 17:21'
labels:
  - provider
  - mvp
dependencies: []
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Define the abstract cloud provider interface that allows DeployBox to support multiple VPS providers. This establishes the contract that Hetzner (and future providers) must implement.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Provider interface defines createServer, getServer, deleteServer, and listServers methods
- [x] #2 ServerConfig type captures server type, location, name, and SSH key
- [x] #3 ServerStatus type represents server state (creating, running, stopped, etc.)
- [x] #4 Interface supports async operations with proper error types
- [x] #5 Types exported from src/providers/types.ts
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Implementation Summary

Created comprehensive provider interface in `/Users/chrisarter/Documents/projects2/deploybox/src/providers/types.ts` with:

### Server Status Types
- `ServerStatus` union type with all possible states: initializing, starting, running, stopping, off, deleting, migrating, rebuilding, unknown
- Helper constants for grouping statuses (active, transitioning, inactive)

### Core Types
- `Server` - Provider-agnostic server representation with id, name, ipv4, ipv6, status, serverType, location, createdAt, labels
- `CreateServerConfig` - Configuration for creating servers
- `SSHKey` and `CreateSSHKeyConfig` - SSH key management types

### Error Handling
- `ProviderErrorCode` - Discriminated union of error codes (AUTHENTICATION_FAILED, RESOURCE_NOT_FOUND, RATE_LIMITED, etc.)
- `ProviderError` - Structured error with code, message, provider, cause, statusCode, retryAfter
- `ProviderResult<T>` - Result type for explicit error handling without exceptions
- Helper functions: `ok()`, `err()`, `isOk()`, `isErr()`, `unwrap()`

### Provider Interface
- `CloudProvider` interface with all required methods:
  - `createServer()`, `getServer()`, `getServerByName()`, `listServers()`, `deleteServer()`, `waitForServerReady()`
  - `createSSHKey()`, `getSSHKey()`, `getSSHKeyByName()`, `listSSHKeys()`, `deleteSSHKey()`
- `CreateProvider` factory function type

### Backwards Compatibility
- Preserved `Provider`, `LegacyServer`, `CreateServerOptions` types (marked deprecated)
- Updated hetzner.ts imports to use legacy types

All types use `readonly` for immutability and comprehensive JSDoc documentation.
<!-- SECTION:NOTES:END -->
