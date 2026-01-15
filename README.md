# DeployBox

Free, open-source deployment tool for Laravel applications. Deploy to any VPS with sensible defaults - no proprietary platforms required.

## Features

- **One-command provisioning** - Creates a VPS, installs Docker, configures firewall
- **Zero-downtime deploys** - Docker-based deployments with health checks
- **Automatic HTTPS** - SSL certificates via Let's Encrypt (FrankenPHP/Caddy)
- **Full Laravel stack** - PHP 8.5, PostgreSQL/MySQL, Valkey (Redis), queue workers, scheduler
- **Idempotent operations** - Safe to re-run provisioning and deployments
- **Works with GitHub Actions and Gitea Actions**

## Quick Start

### 1. Create `deploybox.yml` in your project root

```yaml
provider: hetzner

server:
  type: cx21          # Hetzner server type (2 vCPU, 4GB RAM)
  location: nbg1      # Datacenter: nbg1, fsn1, hel1, ash, hil

domain: myapp.com     # Your domain (configure DNS after provisioning)

stack:
  php: "8.5"
  database: postgres  # postgres or mysql
  cache: valkey       # Redis-compatible cache

deploy:
  branch: main
  migrations: true
  queue_restart: true
  scheduler: true
```

### 2. Add GitHub Secrets

Go to your repository Settings > Secrets and variables > Actions:

| Secret | Description |
|--------|-------------|
| `HETZNER_TOKEN` | [Hetzner Cloud API token](https://console.hetzner.cloud/projects) |
| `SSH_PRIVATE_KEY` | Generated during provisioning (save the output) |
| `APP_KEY` | Your Laravel APP_KEY |
| `DB_PASSWORD` | Database password (optional, auto-generated if not set) |

### 3. Create GitHub Actions Workflow

#### Provision (First-time setup)

Create `.github/workflows/provision.yml`:

```yaml
name: Provision Server

on:
  workflow_dispatch:  # Manual trigger only

jobs:
  provision:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Provision server
        uses: christopherarter/deploybox@main
        with:
          command: provision
          hetzner_token: ${{ secrets.HETZNER_TOKEN }}
```

Run this workflow once. Save the output:
- **Server IP** - Add as repository variable `SERVER_IP`
- **SSH Private Key** - Add as secret `SSH_PRIVATE_KEY`

#### Deploy (On every push)

Create `.github/workflows/deploy.yml`:

```yaml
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
        uses: christopherarter/deploybox@main
        with:
          command: deploy
          server_ip: ${{ vars.SERVER_IP }}
          ssh_private_key: ${{ secrets.SSH_PRIVATE_KEY }}
          app_key: ${{ secrets.APP_KEY }}
          db_password: ${{ secrets.DB_PASSWORD }}
```

## Gitea Actions

DeployBox works with [Gitea Actions](https://docs.gitea.com/usage/actions/overview) using the same workflow syntax. Create workflows in `.gitea/workflows/` instead of `.github/workflows/`.

### Provision (Gitea)

Create `.gitea/workflows/provision.yml`:

```yaml
name: Provision Server

on:
  workflow_dispatch:

jobs:
  provision:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Provision server
        uses: christopherarter/deploybox@main
        with:
          command: provision
          hetzner_token: ${{ secrets.HETZNER_TOKEN }}
```

### Deploy (Gitea)

Create `.gitea/workflows/deploy.yml`:

```yaml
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
        uses: christopherarter/deploybox@main
        with:
          command: deploy
          server_ip: ${{ vars.SERVER_IP }}
          ssh_private_key: ${{ secrets.SSH_PRIVATE_KEY }}
          app_key: ${{ secrets.APP_KEY }}
          db_password: ${{ secrets.DB_PASSWORD }}
```

**Note:** Gitea secrets are configured in Repository Settings > Actions > Secrets.

## Action Inputs

| Input | Required | Default | Description |
|-------|----------|---------|-------------|
| `command` | Yes | `deploy` | Command to run: `provision` or `deploy` |
| `hetzner_token` | For provision | - | Hetzner Cloud API token |
| `ssh_private_key` | For deploy | - | SSH private key for server access |
| `server_ip` | For deploy | - | Target server IP address |
| `config_path` | No | `deploybox.yml` | Path to configuration file |
| `app_key` | No | - | Laravel APP_KEY |
| `db_password` | No | Auto-generated | Database password |
| `env_vars` | No | - | Additional environment variables (JSON) |

## Action Outputs

| Output | Description |
|--------|-------------|
| `server_ip` | IP address of the provisioned/deployed server |
| `server_id` | Hetzner server ID |
| `deploy_url` | URL where the application is deployed |

### Using Outputs

```yaml
- name: Deploy
  id: deploy
  uses: christopherarter/deploybox@main
  with:
    command: deploy
    server_ip: ${{ vars.SERVER_IP }}
    ssh_private_key: ${{ secrets.SSH_PRIVATE_KEY }}

- name: Print deploy URL
  run: echo "Deployed to ${{ steps.deploy.outputs.deploy_url }}"
```

## Configuration Reference

Full `deploybox.yml` options:

```yaml
provider: hetzner              # Cloud provider (currently only hetzner)

server:
  name: my-app                 # Server name (default: derived from domain)
  type: cx21                   # Server type (cx11, cx21, cx31, cx41, cx51)
  location: nbg1               # Datacenter location
  image: ubuntu-24.04          # OS image (default: ubuntu-24.04)

domain: myapp.com              # Application domain

stack:
  php: "8.5"                   # PHP version
  database: postgres           # postgres or mysql
  cache: valkey                # Cache server (valkey = Redis-compatible)

deploy:
  branch: main                 # Branch to deploy
  migrations: true             # Run database migrations
  seed: false                  # Run database seeders
  optimize: true               # Cache config/routes/views
  queue_restart: true          # Restart queue workers
  scheduler: true              # Enable cron scheduler
```

## What Gets Deployed

DeployBox generates a Docker Compose stack with:

| Service | Description |
|---------|-------------|
| `app` | FrankenPHP with your Laravel application |
| `queue` | Queue worker running `artisan queue:work` |
| `scheduler` | Cron container running `artisan schedule:run` |
| `database` | PostgreSQL 16 or MySQL 8 |
| `cache` | Valkey (Redis-compatible) |
| `caddy` | Reverse proxy with automatic HTTPS |

## Security

- All secrets are masked in logs (never exposed in output)
- SSH key authentication only (no passwords)
- Firewall configured with only ports 22, 80, 443 open
- Non-root container execution
- Automatic HTTPS via Let's Encrypt

## Requirements

- Hetzner Cloud account with API token
- Domain with DNS pointing to server IP (for HTTPS)
- Laravel 10+ application

## Troubleshooting

### Provision says server already exists

DeployBox uses labels to identify resources. If you want to re-provision:
1. Delete the server from Hetzner Cloud Console
2. Delete the SSH key from Hetzner Cloud Console
3. Run provision again

### SSH connection fails

- Verify `SSH_PRIVATE_KEY` secret contains the full private key (including `-----BEGIN` and `-----END` lines)
- Check that `SERVER_IP` is correct
- Ensure port 22 is not blocked by your network

### Deploy fails with permission errors

- Ensure the `deploy` user was created during provisioning
- Try re-running the provision command

## License

MIT

## Contributing

Contributions welcome! Please read the contributing guidelines first.
