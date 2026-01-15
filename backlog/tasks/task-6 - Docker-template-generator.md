---
id: task-6
title: Docker template generator
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 19:28'
labels:
  - docker
  - mvp
dependencies:
  - task-1
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the EJS template renderer that generates Docker Compose, Dockerfile, and Caddyfile from user configuration. Templates are filled with values from deploybox.yml.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Renders EJS templates with config values
- [x] #2 Generates docker-compose.yml with all services (app, queue, scheduler, database, cache, caddy)
- [x] #3 Generates Dockerfile with FrankenPHP and required PHP extensions
- [x] #4 Generates Caddyfile for automatic HTTPS
- [x] #5 Supports both PostgreSQL and MySQL database options
- [x] #6 Unit tests verify generated output for different configurations
<!-- AC:END -->
