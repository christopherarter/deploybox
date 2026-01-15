# Architecture

How DeployBox works under the hood.

## Overview

DeployBox is a GitHub Action that:
1. **Provisions** a VPS via cloud provider API
2. **Deploys** your Laravel app via SSH + Docker Compose

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  GitHub Action  │────▶│  Hetzner API    │────▶│   Your VPS      │
│  (DeployBox)    │     │  (provision)    │     │   (Docker)      │
└─────────────────┘     └─────────────────┘     └─────────────────┘
         │                                               ▲
         │                      SSH                      │
         └───────────────────────────────────────────────┘
                            (deploy)
```

## Provision Flow

When you run `command: provision`:

1. **Parse Config** - Read and validate `deploybox.yml`
2. **Check Existing** - Look for server with matching name tag
3. **Create Server** - Call Hetzner API to create VPS
4. **Wait for Ready** - Poll until server status is `running`
5. **SSH Setup** - Connect and run setup script:
   - Update system packages
   - Install Docker + Docker Compose
   - Configure UFW firewall (22, 80, 443)
   - Create deploy user
6. **Output** - Return server IP and SSH key

## Deploy Flow

When you run `command: deploy`:

1. **Parse Config** - Read and validate `deploybox.yml`
2. **Generate Templates** - Create Docker Compose + Dockerfile from config
3. **SSH Connect** - Connect to server with provided key
4. **Sync Code** - Transfer application files
5. **Build** - Run `docker compose build`
6. **Migrate** - Run `php artisan migrate --force` (if enabled)
7. **Deploy** - Run `docker compose up -d`
8. **Cleanup** - Remove old Docker images

## Server Architecture

After deployment, your server runs these containers:

```
┌─────────────────────────────────────────────────────────────┐
│                         Your VPS                            │
│                                                             │
│  ┌─────────┐  ┌─────────┐  ┌───────────┐  ┌─────────────┐  │
│  │   app   │  │  queue  │  │ scheduler │  │   caddy     │  │
│  │(franken │  │ (worker)│  │  (cron)   │  │  (reverse   │  │
│  │  php)   │  │         │  │           │  │   proxy)    │  │
│  └────┬────┘  └────┬────┘  └─────┬─────┘  └──────┬──────┘  │
│       │            │             │               │          │
│       ▼            ▼             ▼               │          │
│  ┌─────────────────────────────────────┐        │          │
│  │              database               │        │          │
│  │           (PostgreSQL)              │        │          │
│  └─────────────────────────────────────┘        │          │
│       ▲            ▲             ▲               │          │
│       │            │             │               │          │
│  ┌─────────────────────────────────────┐        │          │
│  │               cache                 │        │          │
│  │             (Valkey)                │        │          │
│  └─────────────────────────────────────┘        │          │
│                                                 │          │
│  ports 80/443 ◀─────────────────────────────────┘          │
└─────────────────────────────────────────────────────────────┘
```

### Container Roles

| Container | Image | Purpose |
|-----------|-------|---------|
| **app** | Custom (FrankenPHP) | Serves HTTP requests |
| **queue** | Same as app | Runs `artisan queue:work` |
| **scheduler** | Same as app | Runs `artisan schedule:run` every minute |
| **database** | postgres:16 | PostgreSQL database |
| **cache** | valkey/valkey | Redis-compatible cache/queue backend |
| **caddy** | caddy:latest | Reverse proxy, automatic HTTPS |

### Networking

- Caddy listens on ports 80 and 443
- Automatic HTTPS via Let's Encrypt
- Internal Docker network for service communication
- Services reference each other by container name (`database`, `cache`)

## Generated Files

DeployBox generates these files on the server:

### docker-compose.yml

```yaml
services:
  app:
    build: .
    environment:
      - APP_KEY=${APP_KEY}
      - DB_CONNECTION=pgsql
      - DB_HOST=database
      - DB_DATABASE=laravel
      - DB_USERNAME=laravel
      - DB_PASSWORD=${DB_PASSWORD}
      - CACHE_DRIVER=redis
      - QUEUE_CONNECTION=redis
      - REDIS_HOST=cache
    depends_on:
      - database
      - cache

  queue:
    build: .
    command: php artisan queue:work --sleep=3 --tries=3
    # ... same env as app

  scheduler:
    build: .
    command: /bin/sh -c "while true; do php artisan schedule:run; sleep 60; done"
    # ... same env as app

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
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy_data:/data

volumes:
  db_data:
  caddy_data:
```

### Dockerfile

```dockerfile
FROM dunglas/frankenphp:latest-php8.5

RUN install-php-extensions \
    pdo_pgsql pdo_mysql pgsql mysqli \
    redis opcache \
    bcmath gd intl zip pcntl sockets exif

WORKDIR /app
COPY . .

RUN composer install --no-dev --optimize-autoloader
RUN php artisan config:cache
RUN php artisan route:cache
RUN php artisan view:cache

EXPOSE 8000
CMD ["frankenphp", "run", "--config", "/etc/caddy/Caddyfile"]
```

## Security

### Server Hardening

- SSH key authentication only (no passwords)
- UFW firewall: only ports 22, 80, 443 open
- Non-root deploy user
- Docker isolation for all services

### Secrets Management

- Secrets stored in GitHub Actions secrets
- Passed to containers via environment variables
- Never written to disk or logs

### Network Security

- All traffic encrypted via HTTPS
- Database and cache not exposed externally
- Internal Docker network isolation
