# Getting Started

Deploy your Laravel app to a fresh VPS in 5 minutes.

## Prerequisites

- A Laravel application
- A [Hetzner Cloud](https://www.hetzner.com/cloud) account
- GitHub repository (or Gitea)

## Step 1: Get a Hetzner API Token

1. Log into [Hetzner Cloud Console](https://console.hetzner.cloud/)
2. Select your project (or create one)
3. Go to **Security** → **API Tokens**
4. Generate a new token with **Read & Write** permissions
5. Copy the token (you won't see it again)

## Step 2: Add Secrets to GitHub

In your repository, go to **Settings** → **Secrets and variables** → **Actions**.

Add these secrets:

| Secret | Description |
|--------|-------------|
| `HETZNER_TOKEN` | Your Hetzner API token |
| `APP_KEY` | Your Laravel app key (`php artisan key:generate --show`) |

## Step 3: Create deploybox.yml

Add this file to your project root:

```yaml
# deploybox.yml
provider: hetzner

server:
  type: cx21          # 2 vCPU, 4GB RAM (~€5/month)
  location: nbg1      # Nuremberg, Germany

stack:
  php: "8.5"
  database: postgres
  cache: valkey

domain: myapp.com     # Your domain (point DNS to server IP after provision)

deploy:
  branch: main
  migrations: true
  queue_restart: true
  scheduler: true
```

## Step 4: Create GitHub Workflow

Create `.github/workflows/deploy.yml`:

```yaml
name: Deploy

on:
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      command:
        description: 'Command to run'
        required: true
        default: 'deploy'
        type: choice
        options:
          - deploy
          - provision

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Run DeployBox
        uses: christopherarter/deploybox@main
        with:
          command: ${{ github.event.inputs.command || 'deploy' }}
          hetzner_token: ${{ secrets.HETZNER_TOKEN }}
          ssh_private_key: ${{ secrets.SSH_PRIVATE_KEY }}
          app_key: ${{ secrets.APP_KEY }}
```

## Step 5: Provision Your Server

1. Go to **Actions** tab in your repository
2. Select **Deploy** workflow
3. Click **Run workflow**
4. Select `provision` as the command
5. Click **Run workflow**

This will:
- Create a new VPS on Hetzner
- Install Docker and dependencies
- Configure firewall (ports 22, 80, 443)
- Generate an SSH key pair
- Output the server IP

After provisioning completes:
1. Copy the `SSH_PRIVATE_KEY` from the workflow output
2. Add it as a secret in your repository
3. Point your domain's DNS A record to the server IP

## Step 6: Deploy Your App

Push to `main` branch, or manually trigger the workflow with `deploy` command.

DeployBox will:
- Build your Laravel app in a Docker container
- Run migrations (if enabled)
- Start the application with FrankenPHP
- Configure automatic HTTPS via Let's Encrypt

## What's Running on Your Server

After deployment, your server runs:

| Service | Description |
|---------|-------------|
| **app** | FrankenPHP serving your Laravel app |
| **queue** | Worker processing jobs |
| **scheduler** | Cron running `artisan schedule:run` |
| **database** | PostgreSQL 16 |
| **cache** | Valkey (Redis-compatible) |

All services are managed via Docker Compose.

## Next Steps

- [Configuration Reference](./configuration.md) - All available options
- [Architecture](./architecture.md) - How it works under the hood
