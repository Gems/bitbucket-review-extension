---
name: deployment-guide
description: >
  Explains how the service is deployed to production, which regions it runs in,
  how the image is scanned, and who owns the deployment steps.
allowed-tools: Bash(python3 *), Bash(${CLAUDE_SKILL_DIR}/scripts/*)
---

# Deployment guide for production

This guide explains how the service is deployed to production.
The service runs in three regions and keeps two standby replicas.

## Steps

1. Build the image.
2. Scan the image for vulnerabilities.
3. Push the image to the registry.
4. Run the database migration.

- Owner: platform team
- Review cadence: **weekly**

```bash
make build
make push REGISTRY=registry.example
make deploy
```

| Region | Replicas | Status |
|---|---|---|
| eu-west | 3 | active |
| ap-south | 2 | active |
| us-east | 3 | active |

Read the [runbook](ops/runbook.md) before you change the alerts.

Failover is automatic. The load balancer moves traffic to a healthy region within one minute.

![Architecture](https://images.example/arch.png)

- [x] Add dashboards
- [x] Add alerts

See the [deploy notes](deploy.md) for the new flow.

| Property | Default | Description |
|---|---|---|
| audit.enabled | true | Enables audit logging. |
| audit.session-cache-size | 50 | Number of sessions to the message broker each node keeps open. |
| audit.consumer.concurrency | 2 | Number of audit event consumers each node opens. |

A reflowed paragraph keeps its words: only the
source lines break at other places.
