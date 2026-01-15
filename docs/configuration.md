# Configuration Reference

All options for `deploybox.yml`.

## Full Example

```yaml
provider: hetzner

server:
  type: cx22
  location: nbg1

stack:
  php: "8.5"
  database: postgres
  cache: valkey

domain: myapp.com

deploy:
  branch: main
  migrations: true
  queue_restart: true
  scheduler: true
```

## Provider

```yaml
provider: hetzner  # Required. Only 'hetzner' supported currently.
```

## Server

```yaml
server:
  type: cx22       # Hetzner server type
  location: nbg1   # Hetzner datacenter
```

### Server Types (Hetzner)

| Type | vCPU | RAM | Disk | ~Price/mo |
|------|------|-----|------|-----------|
| cx22 | 2 | 4 GB | 40 GB | €4 |
| cx32 | 4 | 8 GB | 80 GB | €8 |
| cx42 | 8 | 16 GB | 160 GB | €15 |
| cx52 | 16 | 32 GB | 320 GB | €29 |

### Locations (Hetzner)

| Code | Location |
|------|----------|
| `nbg1` | Nuremberg, Germany |
| `fsn1` | Falkenstein, Germany |
| `hel1` | Helsinki, Finland |
| `ash` | Ashburn, USA |
| `hil` | Hillsboro, USA |

## Stack

```yaml
stack:
  php: "8.5"         # PHP version (default: 8.5)
  database: postgres # postgres or mysql (default: postgres)
  cache: valkey      # valkey only currently (default: valkey)
```

### PHP Versions

- `8.5` (default, recommended)
- `8.4`
- `8.3`

### Database Options

| Value | Image |
|-------|-------|
| `postgres` | PostgreSQL 16 |
| `mysql` | MySQL 8 |

## Domain

```yaml
domain: myapp.com  # Your application domain
```

- Point your DNS A record to the server IP after provisioning
- HTTPS is automatically configured via Let's Encrypt
- Certificate provisioned on first request

## Deploy

```yaml
deploy:
  branch: main         # Git branch to deploy (default: main)
  migrations: true     # Run artisan migrate (default: true)
  queue_restart: true  # Restart queue workers (default: true)
  scheduler: true      # Enable scheduler container (default: true)
```

### deploy.branch

The git branch to deploy. Deployments are triggered on push to this branch.

### deploy.migrations

When `true`, runs `php artisan migrate --force` during deployment.

### deploy.queue_restart

When `true`, restarts the queue worker container to pick up new code.

### deploy.scheduler

When `true`, runs a scheduler container that executes `php artisan schedule:run` every minute.

## Environment Variables

Application environment variables are passed via GitHub Actions secrets:

| Secret | Maps To | Required |
|--------|---------|----------|
| `APP_KEY` | `APP_KEY` | Yes |
| `DB_PASSWORD` | `DB_PASSWORD` | Auto-generated if not set |

Additional secrets can be added and will be passed to the container (future feature).

## Defaults

If you omit optional fields, these defaults apply:

```yaml
provider: hetzner

server:
  type: cx22
  location: nbg1

stack:
  php: "8.5"
  database: postgres
  cache: valkey

deploy:
  branch: main
  migrations: true
  queue_restart: true
  scheduler: true
```

Minimal valid config:

```yaml
provider: hetzner
domain: myapp.com
```
