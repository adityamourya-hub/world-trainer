# The Rend Product Positioning One-Pager

Status: Draft v1.0
Date: 2026-04-07

## Positioning Statement
The Rend is a deterministic simulation replay and verification platform.

Unlike generic renderers, The Rend combines:
- deterministic simulation outputs,
- replay artifact contracts,
- cryptographic hash-chain signatures,
- independent verification surfaces.

This makes The Rend valuable where trust, auditability, and replay proof matter.

## What Is Commodity vs What Is Defensible

Commodity layer:
- 2D or 3D playback renderer,
- visual HUD,
- standard animation and post effects.

Defensible layer:
- deterministic replay generation,
- schema-validated replay contracts,
- per-frame digest chain and signed manifest,
- verifier endpoint and UI evidence status,
- boundary-frame export for simulation-to-visual traceability.

Moat summary:
The moat is not graphics quality alone. The moat is verifiable truth from input to replay.

## Ideal Customer Profiles

### ICP 1: Competitive Game Studios
Pain:
- anti-cheat disputes and replay tampering claims.

Value:
- trusted replay evidence with signature checks.

### ICP 2: Simulation and Robotics Teams
Pain:
- regression debugging without deterministic evidence.

Value:
- reproducible traces, deterministic diffs, and boundary-state audit.

### ICP 3: Defense and High-Assurance Training Programs
Pain:
- low trust in simulation outcome evidence and after-action review.

Value:
- signed, replayable mission artifacts with verification status.

## Product Tiers and Pricing (Initial Draft)

### Tier A: Community (Free)
- local trace generation,
- local replay rendering,
- schema validation,
- no managed verification services.

Recommended for:
- indie teams and research prototypes.

### Tier B: Pro Verification (USD 499 per month per project)
- everything in Community,
- signed replay manifests,
- verification API,
- deterministic regression report templates,
- priority support for integration.

Recommended for:
- game and simulation teams shipping externally.

### Tier C: Enterprise Assurance (From USD 4000 per month)
- everything in Pro,
- role-based replay evidence workflows,
- auditable key management options,
- SSO and on-prem deployment support,
- compliance and assurance documentation support.

Recommended for:
- defense, robotics, and regulated simulation operations.

## Packaging Model

Primary artifact:
- replay bundle containing trace, manifest, boundary frames, and metadata.

Core verification outputs:
- chain hash,
- payload hash,
- signature validity,
- parity status.

Primary UX promise:
- "Anyone with the bundle and verifier can independently confirm replay integrity."

## Why Customers Will Pay

1. Reduced dispute cost:
- fewer hours spent arguing replay validity.

2. Faster root-cause analysis:
- deterministic artifacts make failures reproducible.

3. Stronger external trust:
- signed outputs improve credibility for partners and auditors.

## 30-60-90 Day Commercialization Plan

### 30 Days
- publish replay verifier CLI and bundle spec,
- produce one public benchmark report on deterministic reproducibility,
- create two demo narratives: anti-cheat and simulation QA.

### 60 Days
- ship hosted verification dashboard,
- add team-level project management and evidence history,
- onboard 3 to 5 design partners.

### 90 Days
- launch paid Pro tier,
- publish case study with measurable dispute-resolution time reduction,
- begin enterprise pipeline conversations.

## Success Metrics

Product metrics:
- replay verification success rate,
- deterministic replay reproducibility pass rate,
- mean time to resolve replay disputes.

Business metrics:
- design partner conversion rate,
- monthly recurring revenue,
- retention at 90 days.

## Immediate Next Business Action
Create a short "proof pack" from current artifacts:
- trench-trace.json,
- trench-trace.manifest.json,
- boundary-frames.json,
- one-page verification report.

Use it as the first customer-facing demo asset for outreach.
