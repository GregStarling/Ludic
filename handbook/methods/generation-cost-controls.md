---
id: LUDIC-M18
title: AI Generation Cost Controls
category: method
license: CC-BY-4.0
stages: [4, 5, 8, 9]
summary: Keep AI-assisted asset production accessible and predictable with $0 defaults, human-approved caps, pre-flight quotes, caching, and fidelity staging.
---

# AI Generation Cost Controls (`LUDIC-M18`)

AI asset generation can drain budgets quickly when an agent retries vague prompts, regenerates unchanged inputs, or produces high-resolution meshes before the core gameplay works. At the same time, indie developers building everything in code or free assets should pay **zero administrative overhead**.

Ludic's cost controls stay completely out of the way when your spend is `$0`, and activate strictly when external paid generation is proposed.

---

## Zero-Overhead Principle

- If you never plan or submit paid external generation requests, **no cost ledger is created** and no extra files appear in `ludic/`.
- By default, every Ludic project has an authorized external generation spend cap of **`$0.00`**.
- Example budgets in documentation, templates, or agent plans **never** authorize spending money.

---

## The Six Safeguards

1. **Human-only cap authorization (Studio `Judge` room or `ludic spend-cap`):** Only a person—via deliberate confirmation in Ludic Studio or in a terminal (`askPerson` / `requirePerson`)—can raise the project spend cap or per-job ceiling above `$0.00`. An agent cannot authorize spend on its own.
2. **Fidelity ladder (validate cheap before paying):**
   - **Stage 1–4 (`$0`):** Code, geometric graybox, procedural audio blips, free/existing assets.
   - **Early visual test (low cost):** Single 2D concept/silhouette check only after graybox playability passes (`ludic verify-play`).
   - **Single production asset:** Only after the vertical slice / reference sheet is approved (`LUDIC-M14`, `LUDIC-M16`).
   - **Batch generation:** Never batch-generate assets until a single representative asset passes `ludic style-check`, `ludic check-model`, and gameplay swap validation.
3. **Pre-flight estimation & cache reuse (`ludic spend-plan`):** Before submitting a job, record the asset purpose, provider, model, exact settings, rights status, worst-case USD estimate, and next verification test. Ludic hashes the input files + provider + model + settings into an `input_fingerprint` (SHA-256) and warns if an identical paid job already exists in the ledger so you reuse instead of re-paying.
4. **Reserve before submit (`ludic spend-reserve`):** Check remaining headroom (`cap - committed`), reserve the worst-case estimate in integer microdollars (`1 USD = 1,000,000 micro_usd`) before calling any paid endpoint, and persist only non-sensitive request IDs.
5. **Reconcile honestly, including failures (`ludic spend-settle`):**
   - When a job completes, record the actual billed amount (replacing the reservation—never double-counting) and save the output locally (`ludic asset-record <file> --gen-id GEN-001 --license "..."` pulls non-sensitive provider/model fields automatically without copying cost numbers into `ASSETS.json`).
   - Keep receipts even for **rejected** assets so total project spend stays accurate.
   - If a request **times out**, mark it `timeout_pending` (`--status timeout`), keeping the reservation locked until you inspect the provider queue and settle the real charge—never blindly resubmit a timed-out paid job!
6. **Secret & privacy hygiene:** Never store API keys, bearer tokens, signed upload/download URLs, or account credentials in `ludic/spend/ledger.json`, project files, or builds. Ludic rejects secret-like strings automatically and keeps `ludic/spend/` out of Git.

---

## Commands

| Command | Purpose |
| :--- | :--- |
| `ludic spend` | Read current cap (`$0` default), billed, reserved, timeout-pending, remaining headroom, and cache hits (read-only; creates no files if unused). |
| `ludic spend-cap --limit USD [--per-job USD] [--reason TEXT]` | Human-only cap authorization (also available directly in Ludic Studio's `Judge` room) to set or adjust the project's external generation ceiling. |
| `ludic spend-plan --asset NAME --purpose TEXT --provider NAME --model NAME --estimate USD [--input FILE]... [--settings JSON] [--next-test TEXT]` | Log a planned generation job, compute `input_fingerprint` for cache/dedup detection, and verify cap headroom without spending. |
| `ludic spend-reserve <GEN-ID> [--request-id ID]` | Lock worst-case estimate before submitting an external job (refused when cap is `$0` or exceeded). |
| `ludic spend-settle <GEN-ID> --status billed\|rejected\|cancelled\|timeout [--billed USD] [--local-file FILE] [--outcome TEXT]` | Replace reservation with actual charge, release cancelled jobs, or lock timed-out jobs pending reconciliation. |
