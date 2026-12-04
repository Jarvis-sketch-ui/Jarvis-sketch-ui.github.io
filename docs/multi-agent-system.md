# Multi-Agent Automation System – Design

Goal: any task (content production, email, reports, code, data, publishing) runs from trigger to verified result **without human input**. A human is contacted only when the system has exhausted every automatic recovery path.

---

## 1. Architecture at a glance

```
Trigger ─► Intake ─► Planner ─► Orchestrator ─┬─► Worker(s) ─► Verifier ─┐
                        ▲                     │        ▲   revise ◄──────┤
                        │ replan              │        └─────────────────┘
                        └──────── Recovery ◄──┤ (on failure)
                                              ├─► Guardian ─► Executor ─► Monitor ─► Learner
                                              │                                        │
                                              └──────────── Memory / Playbooks ◄───────┘
```

Shared building blocks:

| Component | Purpose |
|---|---|
| **Task Record** | One JSON document per task: spec, plan, step states, artifacts, logs. Single source of truth. |
| **Event bus / queue** | Agents never call each other directly; they publish and consume typed messages. |
| **Artifact store** | Files (text, audio, video, data) referenced by ID, never copied through messages. |
| **Memory** | Episodic (past runs), semantic (facts, preferences), procedural (playbooks = proven plans). |
| **Tool registry** | Every external action (API, file, browser, shell) with schema, cost, risk level, fallback. |

---

## 2. The agents

Each agent has a fixed contract: **receives → decides → passes on**.

### 2.1 Intake Agent
- **Receives:** raw trigger – schedule (cron), webhook, email, chat message, file drop, another task's output.
- **Decides:** Is this a real task? Which task type/playbook fits? Priority, deadline, duplicate of a running task?
- **Passes:** `TaskSpec` → Planner
  ```json
  { "task_id": "t-2026-12-04-001", "type": "publish_episode",
    "goal": "Publish part 7 of season 3", "inputs": {...},
    "constraints": {"deadline": "2026-12-04T18:00Z", "budget_usd": 2.0},
    "acceptance": ["video 50-70s", "story continuity ok", "uploaded and public"] }
  ```

### 2.2 Planner Agent
- **Receives:** `TaskSpec` + matching playbooks and past runs from Memory.
- **Decides:** Break the goal into steps (a DAG), pick a worker and tools per step, set per-step success criteria, budget, timeouts, and a risk level per step.
- **Passes:** `Plan` → Orchestrator
  ```json
  { "steps": [
      {"id": "s1", "agent": "research", "needs": [],     "criteria": "..."},
      {"id": "s2", "agent": "writer",   "needs": ["s1"], "criteria": "..."},
      {"id": "s3", "agent": "media",    "needs": ["s2"], "criteria": "..."},
      {"id": "s4", "agent": "executor", "needs": ["s3"], "risk": "external"} ] }
  ```

### 2.3 Orchestrator
- **Receives:** `Plan`, step results, failure events.
- **Decides:** What runs next, what runs in parallel, when a step has timed out, when to call Recovery. Writes a checkpoint after every step, so a crash resumes instead of restarting.
- **Passes:** `StepJob` → Worker; final `TaskResult` → Monitor.

### 2.4 Worker Agents (specialists)
| Worker | Typical work |
|---|---|
| Research | Web/doc search, fact gathering, source collection |
| Writer | Scripts, emails, posts, reports, summaries |
| Coder | Write/modify/run code, scripts, data transforms |
| Analyst | Spreadsheets, metrics, charts, comparisons |
| Media | Image, voice (TTS), video assembly, thumbnails |
| Integrator | Read from external systems (mail, calendar, drive, APIs) |

- **Receive:** `StepJob` = instruction, input artifact IDs, allowed tools, criteria, budget.
- **Decide:** *How* to do the step (approach, tool calls, iterations). Never *whether* to take irreversible actions.
- **Pass:** `StepResult` → Verifier
  ```json
  { "step": "s2", "artifact": "a-script-77", "self_confidence": 0.82,
    "cost_usd": 0.04, "notes": "Kept cliffhanger from part 6" }
  ```

### 2.5 Verifier Agent (critic)
Uses a different prompt (ideally a different/stronger model) than the worker it checks.
- **Receives:** `StepResult` + step criteria + task acceptance criteria.
- **Decides:** one of three verdicts, using automatic checks first (schema, length, duration, tests, lint), then judgement checks (quality, consistency, factuality).
  - `pass` → Orchestrator continues
  - `revise` + concrete feedback → back to the same worker (max 3 rounds)
  - `fail` + reason → Recovery
- **Passes:** `Verdict` → Orchestrator.

### 2.6 Guardian Agent (policy & risk gate)
Every step marked `external` or `irreversible` (publish, send, pay, delete, deploy) passes here first.
- **Receives:** the proposed action + artifacts + policy rules.
- **Decides:** `allow`, `block`, or `hold` based on hard rules: spend limits, rate limits, platform rules, privacy/PII, copyright, allow-listed recipients/accounts, time windows.
- **Passes:** approved action → Executor; blocked action → Recovery (with reason).
- The Guardian's rules are **not** editable by the Learner.

### 2.7 Executor Agent
- **Receives:** approved action.
- **Decides:** nothing creative – executes deterministically, with an **idempotency key** (re-running never double-posts or double-sends), and records a compensation action where possible (e.g. "unlist video", "delete draft").
- **Passes:** `ActionReceipt` (IDs, URLs, status) → Orchestrator.

### 2.8 Monitor Agent
- **Receives:** `TaskResult` and receipts.
- **Decides:** Did the real-world outcome happen? (video is public, email delivered, file present, job green). Schedules later outcome checks (e.g. views after 24 h).
- **Passes:** `RunReport` (success, cost, time, retries, outcome metrics) → Memory and Learner. Optional short digest to you (daily, not per task).

### 2.9 Recovery Agent
- **Receives:** any failure event with full context.
- **Decides:** which recovery strategy applies (see section 3).
- **Passes:** retry instruction → Orchestrator, or replan request → Planner, or escalation → you (last resort only).

### 2.10 Learner Agent
- **Receives:** run reports, verdict histories, recovery events, outcome metrics.
- **Decides:** what to change (prompts, playbooks, tool choice, thresholds, routing) – and proves each change before rollout (section 4).
- **Passes:** versioned updates → Memory / prompt & playbook registry.

---

## 3. Error handling

### 3.1 Failure ladder (applied in order, cheapest first)

| # | Failure type | Example | Automatic response |
|---|---|---|---|
| 1 | Transient | timeout, 429, 503, network | Retry with exponential backoff + jitter (e.g. 3×: 2 s, 8 s, 30 s) |
| 2 | Bad output | Verifier says `revise` | Worker revises with feedback, max 3 rounds |
| 3 | Persistent bad output | still failing after 3 rounds | Escalate model tier or switch worker strategy, then retry |
| 4 | Tool broken | API down, auth expired | Circuit breaker opens; use fallback tool from registry; refresh token |
| 5 | Plan wrong | step impossible, missing input | Planner replans **from the failed node only**, keeps finished steps |
| 6 | Policy block | Guardian `block` | Modify artifact to satisfy rule and resubmit, or skip optional step |
| 7 | Side effect went wrong | wrong post published | Run recorded compensation action (saga rollback) |
| 8 | Stuck / unknown | no progress, budget exhausted | Task goes to dead-letter queue; one notification to you with summary, cause, and a one-click "retry / skip" option |

### 3.2 Safety mechanisms
- **Checkpoints** after each step → resume after crash.
- **Idempotency keys** on all external actions → safe retries.
- **Budgets** per task (money, tokens, time) → hard stop instead of runaway loops.
- **Watchdog**: any step without a heartbeat for N minutes is killed and retried.
- **Deadline awareness**: if a deadline is at risk, Orchestrator switches to a "fast path" (cheaper model, fewer revisions) instead of missing it.
- **Graceful degradation**: optional steps (e.g. thumbnail variant) may be skipped; required steps may not.

---

## 4. Self-improvement loop

```
Run ─► RunReport ─► Learner finds pattern ─► proposes change ─► tests on eval set
   ▲                                                               │
   └──────── promote (if better)  ◄─── shadow / A-B run  ◄─────────┘
                   └── auto-rollback if metrics drop
```

1. **Measure every run:** success first try (y/n), revision count, recovery steps used, cost, duration, outcome KPI (e.g. views, open rate, test pass).
2. **Turn failures into tests:** every `fail`, escalation, or user correction becomes a case in a growing **eval set** for that task type.
3. **Find patterns:** Learner clusters recurring problems ("scripts too long in 40 % of runs", "TTS API fails on Sundays").
4. **Propose a change**, versioned: prompt edit, new checklist item for the Verifier, different tool/model, new playbook step, tuned threshold.
5. **Prove it:** run the new version against the eval set; then in **shadow mode** (runs in parallel, output not published) or A/B on a share of real tasks.
6. **Promote or reject** based on metrics; keep the old version for **automatic rollback** if live metrics fall.
7. **Playbook distillation:** a plan that succeeds repeatedly is stored as a playbook, so the Planner reuses it instead of planning from scratch → faster, cheaper, more reliable.
8. **Outcome learning:** delayed metrics (e.g. 24 h views per episode) are fed back so the system optimises for real results, not just "task completed".

Limits on self-change: the Learner cannot edit Guardian rules, budgets, or its own evaluation criteria – those change only by you.

---

## 5. Autonomy levels per action

| Level | Meaning | Examples |
|---|---|---|
| A – full auto | No gate | research, drafts, internal files |
| B – Guardian gate | Auto if policy passes | publish to own channels, send to allow-listed recipients |
| C – Guardian + confidence ≥ threshold | Auto only if Verifier confidence is high, else held for one retry cycle | new recipients, spending above small limit |
| D – human only | Never automatic | payments above limit, deleting accounts, legal/contract actions |

Actions move from C to B automatically once their track record is good (e.g. 50 consecutive clean runs).

---

## 6. Worked example – daily episode for *Midnight Case Files*

| Step | Agent | Does | Hands over |
|---|---|---|---|
| 1 | Intake | 07:00 cron fires `publish_episode` | TaskSpec (season 3, part 7) |
| 2 | Planner | Loads "daily episode" playbook | Plan: recap → script → voice → video → thumbnail → upload → check |
| 3 | Research | Pulls season bible + parts 1-6 from memory | Continuity notes |
| 4 | Writer | Writes ~150-word script with cliffhanger | Script |
| 5 | Verifier | Checks length, continuity, "creepy not gory" rule | `revise` (too long) → Writer fixes → `pass` |
| 6 | Media | TTS voice, assembles 60 s vertical video + subtitles, thumbnail | Video file, thumbnail |
| 7 | Verifier | Duration 50-70 s, audio present, subtitles synced | `pass` |
| 8 | Guardian | Own channel? daily upload limit? AI-content label set? | `allow` |
| 9 | Executor | Uploads to YouTube/TikTok/Instagram with idempotency key | Video IDs + URLs |
| 10 | Monitor | Confirms videos are public; schedules 24 h view check | RunReport |
| 11 | Learner | Notices parts with a question in the title get +20 % views | Tests title rule in A/B, promotes if confirmed |

If e.g. the TTS API is down at step 6: retry ×3 → circuit breaker → fallback voice provider → continue. Only if every provider fails before the deadline do you get one message.

---

## 7. Minimal implementation stack

- **Workflow engine / state:** a durable workflow engine (e.g. Temporal) or a Postgres table with a state machine.
- **Queue:** Redis, Postgres `LISTEN/NOTIFY`, or a cloud queue.
- **Agents:** each agent = one prompt + allowed tools + JSON input/output schema; large model for Planner/Verifier/Learner, smaller fast model for routine workers.
- **Memory:** Postgres + vector index for episodic/semantic memory; Git-versioned folder for prompts and playbooks.
- **Observability:** structured logs per task ID, cost tracking, a dashboard of the metrics in section 4.

Build order: Intake → Planner → Orchestrator → one Worker → Verifier → Executor (end-to-end for one task type) → Guardian → Recovery → Monitor → Learner → more workers and task types.
