# DX Ideas

Scratch pad for developer experience improvements. Work backward from the ideal experience, then make it real.

---

## Current Pain Points

What's awkward about the current flow?

- **Two-step setup**: Provision then deploy requires manual intervention (copy SSH key, update secrets)
- **DNS timing**: Have to wait for provision to complete before knowing the IP to point DNS at
- **Secrets management**: Manually adding secrets to GitHub is tedious
- **No visibility**: Can't easily see what's running or check logs
- **No local testing**: Can't test the Docker setup locally before deploying

---

## Idea: Zero-Config First Deploy

What if first deploy was truly zero-config?

```yaml
# Minimal deploybox.yml
provider: hetzner
```

- Auto-detect Laravel project
- Generate a temporary subdomain: `myapp-abc123.deploybox.dev`
- Store SSH key automatically (GitHub API? Encrypted in repo?)
- DNS handled automatically via wildcard

**Questions:**
- Do we want to run a DNS service?
- Security implications of auto-storing keys?

---

## Idea: CLI Tool

What if there was a local CLI in addition to the GitHub Action?

```bash
# Local development
npx deploybox init          # Create deploybox.yml interactively
npx deploybox check         # Validate config
npx deploybox build         # Test Docker build locally
npx deploybox logs          # Stream logs from server
npx deploybox ssh           # SSH into server
npx deploybox status        # Show running services
```

**Benefits:**
- Test before push
- Debug without going through CI
- Interactive setup

---

## Idea: Dashboard

Simple web UI showing:

- Server status (up/down, resources)
- Recent deployments
- Logs viewer
- Environment variables editor

**Questions:**
- Where does this run? Separate service? On the server itself?
- Auth?

---

## Idea: Preview Environments

Deploy PR branches to temporary environments:

```yaml
# deploybox.yml
preview:
  enabled: true
  domain: pr-{number}.preview.myapp.com
```

Each PR gets its own:
- Subdomain
- Database (seeded from production or fixtures)
- Auto-cleanup on merge

**Questions:**
- Cost management (spin down idle previews?)
- Database seeding strategy

---

## Idea: Smarter Defaults

Detect more from the Laravel project:

```php
// Detect from config/database.php
'default' => env('DB_CONNECTION', 'pgsql')  // → database: postgres

// Detect from config/queue.php
'default' => env('QUEUE_CONNECTION', 'redis')  // → enable queue worker

// Detect from app/Console/Kernel.php
$schedule->command('...')  // → enable scheduler
```

Less config = better DX.

---

## Idea: Deployment Hooks

```yaml
deploy:
  before:
    - npm run build
    - php artisan optimize
  after:
    - php artisan cache:clear
    - curl -X POST https://slack.com/webhook/...
```

---

## Idea: Better Error Messages

Current:
```
Error: Hetzner API error: 401 - Unauthorized
```

Better:
```
Authentication failed with Hetzner.

Check that:
  1. HETZNER_TOKEN secret is set in repository settings
  2. Token has Read & Write permissions
  3. Token hasn't expired

Generate a new token at:
  https://console.hetzner.cloud/projects/YOUR_PROJECT/security/tokens
```

---

## Idea: Gitea Support

Same workflow, different CI:

```yaml
# .gitea/workflows/deploy.yml
- uses: christopherarter/deploybox@main
  with:
    command: deploy
```

**Questions:**
- How different is Gitea Actions from GitHub Actions?
- Secrets management differences?

---

## Idea: Multi-Provider

```yaml
provider: digitalocean  # or vultr, linode, aws-lightsail
```

Abstract the provider interface, implement for each cloud.

Already have the `Provider` interface - just need implementations.

---

## Priorities

What matters most for MVP?

1. **Reliability** - Deploy should never fail silently
2. **Clear errors** - When it fails, tell me exactly why and how to fix
3. **Minimal config** - Smart defaults, detect from project
4. **Fast deploys** - Layer caching, minimal rebuild

What can wait?

- Preview environments
- Dashboard
- Multi-provider
- CLI tool

---

## Decisions

### 2024-01: Stay as GitHub Action, no central service

Considered: CLI + deploybox.to API service (like Forge but open source)

Rejected because:
- Adds operational complexity (running a SaaS)
- Ironic: "no proprietary platforms" but creates one
- Out of scope for MVP
- Self-hostable option just shifts complexity to users

**Decision:** Keep it simple. GitHub Action that provisions and deploys. No external dependencies beyond the cloud provider API.

Focus instead on:
- Making the GitHub Action DX as smooth as possible
- Clear error messages
- Smart defaults
- Minimal config

---

## Notes

_Add notes here as we explore ideas..._
