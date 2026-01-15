# DeployBox Documentation

Free, open-source Laravel deployments. No proprietary platforms required.

## Current State

- [Getting Started](./getting-started.md) - First deployment in 5 minutes
- [Configuration](./configuration.md) - All `deploybox.yml` options
- [Architecture](./architecture.md) - How it works under the hood

## Ideas & Future

- [DX Ideas](./dx-ideas.md) - Scratch pad for developer experience improvements

---

## Quick Example

```yaml
# deploybox.yml
provider: hetzner

server:
  type: cx22
  location: nbg1

domain: myapp.com
```

```yaml
# .github/workflows/deploy.yml
- uses: christopherarter/deploybox@main
  with:
    command: provision
    hetzner_token: ${{ secrets.HETZNER_TOKEN }}
```

That's it. Server provisioned, Laravel deployed.
