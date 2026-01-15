---
id: task-3
title: SSH client
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 17:17'
labels:
  - foundation
  - mvp
dependencies: []
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement SSH connection handling for server provisioning and deployment. Handles key-based authentication and remote command execution.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Connects to servers using SSH private key authentication only
- [x] #2 Executes remote commands and returns stdout/stderr
- [x] #3 Uploads files to remote server (for Docker configs)
- [x] #4 Handles connection timeouts and retries gracefully
- [x] #5 Never logs private keys or sensitive connection details
- [x] #6 Unit tests with mocked SSH for deploy logic
<!-- AC:END -->
