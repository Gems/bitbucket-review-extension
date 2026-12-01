---
name: deployment-guide
description: >
  Explains how the service is deployed to production, which regions it runs in,
  and who owns the deployment steps.
allowed-tools: Bash(python3 *)
---

# Deployment guide

This guide explains how the service is deployed to production.
The service runs in two regions and keeps one standby replica.

## Steps

1. Build the image.
2. Push the image to the registry.
3. Run the database migration.

- Owner: platform team
- Review cadence: monthly
- Contact: #platform channel

```bash
make build
make push REGISTRY=old.example
make deploy
```

| Region | Replicas | Status |
|---|---|---|
| eu-west | 3 | active |
| us-east | 2 | standby |

Read the [runbook](runbook.md) before you change the alerts.

The old paragraph talks about a manual failover process that nobody uses any more.

![Architecture](https://images.example/arch.png)

- [ ] Add dashboards
- [x] Add alerts

See the [deploy notes](deploy.md) for the old flow.

| Property | Default | Description |
|---|---|---|
| audit.enabled | true | Enables audit logging. |

A reflowed paragraph keeps its words: only the source
lines break at other places.
