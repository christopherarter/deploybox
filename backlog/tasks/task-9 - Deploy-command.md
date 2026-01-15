---
id: task-9
title: Deploy command
status: Done
assignee: []
created_date: '2026-01-14 16:55'
updated_date: '2026-01-15 19:51'
labels:
  - command
  - mvp
dependencies:
  - task-1
  - task-3
  - task-6
  - task-7
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the deployment logic that builds and deploys the Laravel application to the provisioned server. This is the command users run on every push to deploy changes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Validates deploybox.yml configuration
- [x] #2 Generates Docker Compose + Dockerfile from templates
- [x] #3 SSHs into server and syncs latest code (git pull or rsync)
- [x] #4 Builds new Docker images on the server
- [x] #5 Runs migrations if enabled in config
- [x] #6 Runs docker compose up with health checks
- [x] #7 Restarts queue workers if enabled in config
- [x] #8 Cleans up old Docker images after successful deploy
- [x] #9 Outputs deployment status and any errors
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Implementation Summary

### Changes to deploy.ts
1. **Health checks**: Changed `docker compose up -d` to `docker compose up -d --wait` to wait for containers to be healthy
2. **Caddyfile upload**: Now generates and uploads Caddyfile alongside docker-compose.yml and Dockerfile
3. **Docker image cleanup**: Added `cleanupDockerImages()` function that runs `docker image prune -f` after successful deploy
4. **Improved output**: Added deployment timing, better success/failure messages, and deploy_duration output
5. **Constants**: Extracted TOTAL_STEPS (8) and APP_PATH for maintainability

### Test Coverage (66 tests in deploy.test.ts)
- Configuration validation
- Required inputs validation
- SSH connection
- Docker file generation
- Code sync with rsync
- File uploads
- Docker build and service start
- Post-deploy tasks (migrations, seeding, optimization, queue restart)
- Docker image cleanup
- GitHub Action outputs
- Error handling
- SSH disconnect in finally block
<!-- SECTION:NOTES:END -->
