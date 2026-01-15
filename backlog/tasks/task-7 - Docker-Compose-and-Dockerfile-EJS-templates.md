---
id: task-7
title: Docker Compose and Dockerfile EJS templates
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 19:44'
labels:
  - docker
  - mvp
dependencies: []
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the EJS template files that define the Docker infrastructure for Laravel deployments. These templates are rendered by the generator with user-specific configuration values.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 docker-compose.yml.ejs template includes app, queue, scheduler, database, cache, and caddy services
- [x] #2 Dockerfile.ejs installs all Laravel-required PHP extensions via install-php-extensions
- [x] #3 Caddyfile.ejs configures automatic HTTPS for the domain
- [x] #4 Templates use EJS syntax for conditional database selection (postgres vs mysql)
- [x] #5 Templates follow the exact structure specified in CLAUDE.md
- [x] #6 OPcache and JIT configured for PHP 8.5 production
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completed as part of task-6 (Docker template generator). All EJS templates were created in that task.
<!-- SECTION:NOTES:END -->
