# DeployBox

A free, open-source deployment tool for Laravel applications. Deploy to any VPS with sensible defaults—no proprietary platforms required.

- All implementation tasks should be done by the devops-typescript-expert agent.

## Project Vision

DeployBox is a GitHub Action (with Gitea support) that provides a free alternative to Laravel Forge. It handles server provisioning and application deployment with best practices baked in.

**Core Philosophy:**
- Simple over feature-complete
- Convention over configuration
- Single server, single app (MVP)
- Docker-based for reproducibility

## MVP Scope

### What It Does
1. **Provision** - Creates a VPS via Hetzner API, installs Docker
2. **Deploy** - Builds and deploys Laravel app via Docker Compose

### What It Doesn't Do (Yet)
- Multi-server / load balancing
- Multiple apps per server
- Rollback (redeploy previous commit instead)
- Database backups (manual setup)
- Monitoring/alerting

## Technical Stack

### Server Runtime (Docker Compose)
- **Runtime:** FrankenPHP with PHP 8.5 (PHP + web server + automatic HTTPS)
- **Database:** PostgreSQL 16 (default) or MySQL 8
- **Cache/Queue:** Valkey (Redis-compatible, fully open source)
- **Scheduler:** Cron container running `artisan schedule:run`
- **Queue Worker:** Separate container running `artisan queue:work`

### PHP Extensions (Laravel Requirements)
All extensions required by Laravel 12+ are pre-installed:

**Core Laravel Requirements:**
- ctype, curl, dom, fileinfo, filter, hash, mbstring, openssl, pcre, pdo, session, tokenizer, xml

**Database Drivers:**
- pdo_pgsql, pdo_mysql, pgsql, mysqli

**Cache/Queue:**
- redis (for Valkey/Redis connections)

**Performance:**
- opcache (with JIT enabled for PHP 8.5)

**Common Laravel Packages:**
- bcmath (precise math), gd (images), intl (i18n), zip (archives), pcntl (Horizon), sockets, exif

### Deployment
- **Provisioning:** Hetzner Cloud API (v1)
- **Configuration:** SSH + Docker Compose
- **Secrets:** GitHub Actions secrets / Gitea secrets
- **SSL:** Let's Encrypt via FrankenPHP/Caddy automatic HTTPS

## Configuration

Users create `deploybox.yml` in their project root:

```yaml
# deploybox.yml
provider: hetzner

server:
  type: cx21          # Hetzner server type
  location: nbg1      # Datacenter location

stack:
  php: "8.5"
  database: postgres  # postgres or mysql
  cache: valkey

domain: myapp.com

deploy:
  branch: main
  migrations: true
  queue_restart: true
  scheduler: true
```

## Project Structure

```
deploybox/
├── action.yml                 # GitHub Action definition
├── src/
│   ├── index.ts              # Action entrypoint
│   ├── commands/
│   │   ├── provision.ts      # Server provisioning logic
│   │   └── deploy.ts         # Deployment logic
│   ├── providers/
│   │   ├── types.ts          # Provider interface
│   │   └── hetzner.ts        # Hetzner API client
│   ├── docker/
│   │   ├── templates/        # Docker Compose templates
│   │   │   ├── docker-compose.yml.ejs
│   │   │   ├── Dockerfile.ejs
│   │   │   └── Caddyfile.ejs
│   │   └── generator.ts      # Template renderer
│   ├── ssh/
│   │   └── client.ts         # SSH connection handling
│   ├── config/
│   │   ├── parser.ts         # deploybox.yml parser
│   │   └── schema.ts         # Config validation schema
│   └── utils/
│       └── logger.ts
├── templates/
│   └── deploybox.example.yml # Example config for users
├── dist/                      # Compiled action (git-tracked for Actions)
├── tests/
└── docs/
```

## GitHub Action Usage

```yaml
# .github/workflows/deploy.yml
name: Deploy

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Deploy to production
        uses: deploybox/deploybox@v1
        with:
          command: deploy  # or 'provision' for first-time setup
          hetzner_token: ${{ secrets.HETZNER_TOKEN }}
          ssh_private_key: ${{ secrets.SSH_PRIVATE_KEY }}
```

## Environment Variables / Secrets

### Required for Provisioning
- `HETZNER_TOKEN` - Hetzner Cloud API token

### Required for Deployment
- `SSH_PRIVATE_KEY` - Private key for server access (generated during provision)
- `SERVER_IP` - Target server IP (output from provision, store in GitHub vars)

### Application Secrets (passed to container)
- `APP_KEY` - Laravel app key
- `DB_PASSWORD` - Database password (auto-generated during provision if not set)

## Development Guidelines

### Language & Tools
- TypeScript for the action
- Use `@actions/core`, `@actions/exec` for GitHub Actions integration
- Use `node-ssh` or similar for SSH operations
- Use `zod` for config validation
- EJS for Docker template rendering

### Code Style
- Prefer functional exports over classes (use factory functions like `createXxx()` that return interface implementations)
- Use pure functions where possible; encapsulate state via closures when needed
- Define interfaces in `types.ts` files for shared contracts
- Clear error messages with actionable suggestions
- Idempotent operations (safe to re-run)

### Testing
- Unit tests for config parsing, template generation
- Integration tests against Hetzner (use smallest server, cleanup after)
- Mock SSH for deploy logic tests

### Security Considerations
- Never log secrets or tokens
- Validate all user input from deploybox.yml
- Use SSH key authentication only (no passwords)
- Minimal server attack surface (only ports 22, 80, 443)

## Docker Architecture

### Generated docker-compose.yml Structure
```yaml
services:
  app:
    build: .
    environment:
      - APP_KEY=${APP_KEY}
      - DB_CONNECTION=pgsql
      - DB_HOST=database
      - CACHE_DRIVER=redis
      - QUEUE_CONNECTION=redis
      - REDIS_HOST=cache
    depends_on:
      - database
      - cache
    labels:
      - "caddy=${DOMAIN}"
      - "caddy.reverse_proxy={{upstreams 8000}}"

  queue:
    build: .
    command: php artisan queue:work --sleep=3 --tries=3
    depends_on:
      - database
      - cache

  scheduler:
    build: .
    command: /bin/sh -c "while true; do php artisan schedule:run; sleep 60; done"
    depends_on:
      - database
      - cache

  database:
    image: postgres:16
    volumes:
      - db_data:/var/lib/postgresql/data
    environment:
      - POSTGRES_DB=laravel
      - POSTGRES_USER=laravel
      - POSTGRES_PASSWORD=${DB_PASSWORD}

  cache:
    image: valkey/valkey:latest

  caddy:
    image: caddy:latest
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - caddy_data:/data

volumes:
  db_data:
  caddy_data:
```

### Generated Dockerfile
```dockerfile
FROM dunglas/frankenphp:latest-php8.5

# Install PHP extensions required for Laravel
# Core: ctype, curl, dom, fileinfo, filter, hash, mbstring, openssl, pcre, pdo, session, tokenizer, xml
# Database: pdo_pgsql, pdo_mysql, pgsql, mysqli
# Cache: redis
# Performance: opcache
# Common packages: bcmath, gd, intl, zip, pcntl, sockets, exif
RUN install-php-extensions \
    ctype curl dom fileinfo filter hash mbstring openssl pcre pdo session tokenizer xml \
    pdo_pgsql pdo_mysql pgsql mysqli \
    redis opcache \
    bcmath gd intl zip pcntl sockets exif

# Configure OPcache for production
RUN echo "opcache.enable=1" >> "$PHP_INI_DIR/conf.d/opcache.ini" && \
    echo "opcache.memory_consumption=256" >> "$PHP_INI_DIR/conf.d/opcache.ini" && \
    echo "opcache.jit_buffer_size=256M" >> "$PHP_INI_DIR/conf.d/opcache.ini" && \
    echo "opcache.jit=1255" >> "$PHP_INI_DIR/conf.d/opcache.ini"

WORKDIR /app
COPY . .

RUN composer install --no-dev --optimize-autoloader
RUN php artisan config:cache
RUN php artisan route:cache
RUN php artisan view:cache

EXPOSE 8000
CMD ["frankenphp", "run", "--config", "/etc/caddy/Caddyfile"]
```

## Provision Flow

1. Validate `deploybox.yml`
2. Check if server already exists (by name tag)
3. If not, create server via Hetzner API
4. Wait for server to be ready
5. SSH in and run setup script:
   - Update system packages
   - Install Docker + Docker Compose
   - Configure firewall (ufw: 22, 80, 443)
   - Create deploy user with SSH key
6. Output server IP (store in GitHub vars)

## Deploy Flow

1. Validate `deploybox.yml`
2. Generate Docker Compose + Dockerfile from templates
3. SSH into server
4. Git pull latest code (or rsync)
5. Build new Docker images
6. Run migrations (if enabled)
7. Docker Compose up with health checks
8. Restart queue workers (if enabled)
9. Cleanup old images

## Future Considerations (Post-MVP)

- Additional providers (DigitalOcean, Vultr, Linode)
- Database backups to S3-compatible storage
- Zero-downtime deploys with blue-green
- Multiple apps per server via Traefik
- Rollback command
- Laravel Horizon support
- Log shipping
- Basic health monitoring
- Gitea Actions support

<!-- BACKLOG.MD MCP GUIDELINES START -->

<CRITICAL_INSTRUCTION>

## BACKLOG WORKFLOW INSTRUCTIONS

This project uses Backlog.md MCP for all task and project management activities.

**CRITICAL GUIDANCE**

- If your client supports MCP resources, read `backlog://workflow/overview` to understand when and how to use Backlog for this project.
- If your client only supports tools or the above request fails, call `backlog.get_workflow_overview()` tool to load the tool-oriented overview (it lists the matching guide tools).

- **First time working here?** Read the overview resource IMMEDIATELY to learn the workflow
- **Already familiar?** You should have the overview cached ("## Backlog.md Overview (MCP)")
- **When to read it**: BEFORE creating tasks, or when you're unsure whether to track work

These guides cover:
- Decision framework for when to create tasks
- Search-first workflow to avoid duplicates
- Links to detailed guides for task creation, execution, and completion
- MCP tools reference

You MUST read the overview resource to understand the complete workflow. The information is NOT summarized here.

</CRITICAL_INSTRUCTION>

<!-- BACKLOG.MD MCP GUIDELINES END -->
