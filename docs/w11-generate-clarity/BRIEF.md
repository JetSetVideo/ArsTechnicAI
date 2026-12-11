# W11 — Workshop Generate: prompt chain clarity (frozen vocabulary + acceptance)

**Status:** planned — no product code until ambiguities in §5 are answered.  
**Depends on:** W10 Generate / Prompt / Import (built — see `docs/w10-generate/RESULTS.md`).  
**Intake:** advocate `2026-12-11`; code map surveyor `2026-12-11`; standing prefs in `docs/merge/LEDGER.md` (W11 block).  
**Gates when built:** same as `PROGRAM.md` — `tsc`, `vitest`, dev on **3010**, shots, multi-agent review.

## What you asked for (your words)

Build a **readable pipeline on the canvas**: bring assets in, **chain prompt/script steps** to refine the words, **wire into Generate** (characters, prompts, pictures), run, then **hand off to the next node**. Fix Generate so the **prompt you edit is understandable** (tags, not UUID soup), **runs and saves sit next to warnings**, **card Run and toolbar Run pipeline agree**, and **dangling wires** behave like Figma/Comfy (wheel or cancel on canvas click). Keep **picture version scrubbing** and **which image goes downstream** working.

**Process:** expand vocabulary in MD before code (this file); screenshot + multi-agent UI review; tests for success and failure states; update README / Design / Structure where behaviour changes; **GitHub push only when you say** at round close.

**How you test:** MacBook trackpad + Safari first; mouse when checking clicks; real pinch only when claiming zoom behaviour.

---

## 1) Vocabulary

| Term | What exists today | What W11 means |
|------|-------------------|----------------|
| **Workshop canvas** | Infinite graph: cards, wires, groups, inspector | Focus: *readability* of Import → author → Generate → next |
| **Import assets** | W10 **Import** (`import`) — pictures, docs, video, … | Chain entry; doc text → Generate **`documents`** and/or upstream **Prompt** |
| **Prompt node** | W10 **Prompt** (`prompt`): text, Avoid, `{vars}`, lists, “Improve with AI” | Primary **authoring** for generation words; **`text`** → Generate **`prompt`** (multi) |
| **Script node** (ambiguous) | (a) **script-gen** / screenplay nodes with `@{script:<nodeId>}`; (b) shorthand for “anything that outputs text” | **Decision pending (§5):** user-facing **Prompt** on the image/copy path; **Script** only when format is screenplay |
| **Chained prompt/script nodes** | Multiple edges into Generate `prompt`, `documents`, `characters`, `pictures` | Combined **prompt story** visible in one place (plan + inspector), not opaque blobs |
| **Generate** | W10 **Generate** (`generate`): 9 inputs, `instruction`, `generatePlan` → runner | Hub that assembles wired inputs + instruction per run |
| **Characters / Prompts / Pictures** | Ports: `characters`, `prompt` (label **Prompts**), `pictures` (+ role chips in panel) | User mental model “who / words / refs”; other ports may be grouped (decision §5) |
| **GeneratePanel_input** | Today: `instruction` textarea + **Inputs** list; exact text in `<details>` | **One primary prompt entry**: composed, tagged, expandable |
| **`@{script:uuid}`** | Storage in `scriptComposition.ts` / script-gen | **Never** primary UI; show **`@Node title`** pills with nested expand |
| **Exact prompt / run 1 of N** | Bottom `<details>` on Generate panel | Lives **on** the main prompt entry (preview + attached pictures for that run) |
| **Card “Set up”** | Generate `ownsRun: true` — spend in panel only | Card shows **same plan line** as panel (runs, ≈$, blockers); must not look runnable when blocked |
| **Run pipeline · ≈ $** | Toolbar `runQuote` / `runAll` | **Decision pending:** selection-aware quote vs always full pipeline |
| **Dangling wire** | `pendingEdge`; wheel on drop; Esc / right-click canvas cancel | **Decision pending:** left-click empty canvas — wheel vs cancel; add-node while pending completes wire |
| **Picture stack** | **VersionScrubber**; **This one \| All N** → `outputAll` | Regression guard — must stay when ports/layout change |

**Decode:** “script” in conversation often means **the text pipeline**, not only Fountain screenplays.

### Code map (surveyor — do not edit until build)

| Area | Primary paths |
|------|----------------|
| Generate ports | `lib/pipeline/nodes/generate.ts`, `lib/pipeline/catalog.ts` |
| Plan / runner | `lib/pipeline/generatePlan.ts`, `lib/pipeline/runners/generate.ts` |
| Generate UI | `components/workshop/nodePanels/GeneratePanel.tsx` |
| Prompt authoring | `lib/pipeline/nodes/prompt.ts`, `lib/pipeline/promptVars.ts`, `PromptPanel.tsx` |
| Script @tags | `lib/pipeline/scriptComposition.ts`, `components/workshop/ScriptTagEditor.tsx` |
| Card / inspector run | `PipelineNodeCard.tsx`, `NodeInspector.tsx`, `registerNodePanel('generate', { ownsRun })` |
| Toolbar run | `components/workshop/flow/CanvasToolbar.tsx`, `lib/pipeline/runQuote.ts` |
| Wire / wheel | `stores/pipelineStore.ts` (`pendingEdge`, `cancelEdge`, `spawnLinkedNode`), `useWireDrag.ts`, `LinkWheelOverlay.tsx`, `useMarquee.ts`, `WorkshopFlow.tsx` |
| Keys / model | `generatePlan.ts` (`hasKey` blockers), `pages/api/pipeline/generate.ts`, `GenerateCardNote` (today omits `hasKey`) |

### Known gaps (evidence for planning)

- Nine visible Generate input ports; “reference” is a **picture role**, not a port.
- `expandScriptReferences` / `ScriptTagEditor` **not** on Generate or Prompt; `generatePlan` does not unroll `@{script:…}`.
- List multiplication may **diverge** between `expandPrompt` and `generatePlan` `combinations(lists)`.
- Left-click empty canvas **does not** cancel `pendingEdge` while wiring (`useMarquee` early return when `wirePending`).
- Card note vs toolbar vs plan **disagree** on key readiness in some paths.
- `docs/w10-generate/CONTRACT.md` still describes stub runner in places — scribe must fix when W11 lands.

---

## 2) Acceptance criteria (stranger-checkable)

### A — Prompt chaining into Generate

- [ ] Two or more **Prompt** nodes (and/or approved text sources) wire into Generate **Prompts**; panel shows **each source by title**, not opaque IDs.
- [ ] **Characters** and **Pictures** accept multiple wires; batch math still matches `generatePlan` / `w10-generate-plan` tests.
- [ ] User-visible copy uses **Prompt** on the authoring path unless node is explicitly screenplay **Script**.
- [ ] Generate **card** port UI is **less crowded** (fewer visible circles, grouping, or “+N more”) without losing connectability — **ergonomist** sign-off.

### B — Interactive prompt entry

- [ ] Main prompt/instruction control shows **clickable @tags** for wired prompt nodes and **nested** inclusion when a prompt references another.
- [ ] **Expand / collapse** resolved text (what the model gets for run 1 — or per run when lists differ).
- [ ] **“Show exact prompt (run 1 of N)”** and attached picture list for that run live **in or on** that control — not only collapsed at the bottom.
- [ ] `{vars}` / list variables / `instruction` editing still work; blocker semantics unchanged in spirit.

### C — Inspector layout

- [ ] **Save to project folder** (and owner folder picker) sits in a clear block with batch/prompt story.
- [ ] **Run first** / **Run all** sit **under** prompt + blockers/warnings.
- [ ] Model unavailable / no API key / wrong provider → Run buttons **visually disabled**; messaging matches **card note + toolbar**.

### D — Card run vs pipeline run

- [ ] Generate **card footer** shows **provider/model readiness** (same truth as panel plan, including **hasKey**).
- [ ] Toolbar behaviour per **§5 ambiguity 4** — selection quote vs pipeline; disabled while any node runs.
- [ ] Card never implies one-click spend when inspector would block.

### E — Wire UX

- [ ] Drag wire, release on empty canvas → wheel and/or cancel per **§5 ambiguity 5**.
- [ ] No “secret” dismiss: left and/or right click on empty canvas cancels dangling wire when that is the chosen UX.
- [ ] **Add node** (menu or wheel) while wire pending → new node **connects** pending end when types match.
- [ ] Valid port drops and refusal messages unchanged.

### F — Process gates

- [ ] This BRIEF frozen before feature code (done at schedule).
- [ ] Screenshots + advocate / interface-smith / ergonomist / breaker on mocked success **and** failure paths.
- [ ] Vitest: plan composition, tag expansion, run guards, wire cancel/wheel; browser smoke on `:3010`.
- [ ] Scribe updates README / Design / Structure / `docs/w10-generate/CONTRACT.md` where stale.

### G — Picture stack (regression)

- [ ] Multi-version import: hover scrub, click front, **This one \| All N** still drives downstream batch (`outputBatch` tests).

---

## 3) Click-path checklist (mouse, Safari-first)

**Happy path — chain then generate**

1. Project → **Workshop**.
2. **Import** → pictures; **Prompt** ×2; optional **Improve with AI** on one.
3. Wire Prompt → Generate **Prompts** (×2); Import → **Pictures**; set role chips if shown.
4. Select Generate → inspector: **@tags**, expand resolved text, run 1 of N inline.
5. **Run first** → one result; **Run all** when price OK; outputs on card and folder preview.

**Failure — don’t spend**

6. Clear API key → warning; Run disabled on panel, honest card note, toolbar consistent.
7. Bad **Save to** folder → blocker before Run, message beside run row.

**Wire**

8. Drag from port → empty canvas → wheel; pick **Prompt** → connected.
9. Start wire → release without connect → canvas click dismisses per chosen UX (§5).
10. Start wire → **Add node** → connection completes.

**Picture**

11. Import 3 → scrub → **This one** vs **All 3** changes batch on Run all.

---

## 4) What would disappoint even if tests pass

- Spend surprise: Run enabled then fails; card vs toolbar price/readiness disagree.
- Unreadable graph: Generate still a “porcupine”; prompt **order** unclear.
- Screenplay habit broken without a clear **Script** home.
- **`@{script:…}`** still visible in editable fields.
- Exact prompt and pictures still below the fold.
- Wire trap: only right-click dismiss; add-node drops half-finished connection.
- Picture regression after port churn.
- Trackpad jank on port reflow without measurement.
- Docs that still describe stub Generate or old Run semantics.

---

## 5) Ambiguities — **blocked until you answer**

| # | Question | Blocks |
|---|----------|--------|
| 1 | **Script vs Prompt rename:** UI strings only, or hide/deprecate `script-gen` on wheel in favour of Prompt + documents? Screenplay under **Script** submenu? | Copy, wheel catalog, scribe |
| 2 | **documents vs prompts:** Auto-flow doc text into same composed prompt UI as wired Prompts, or separate port with merged **preview** only? | `generatePlan`, GeneratePanel |
| 3 | **Generate port clutter:** Which inputs stay on **card face** vs inspector-only / grouped ring (sketch, annotated, style, palette, location, documents)? | `nodes/generate.ts`, card geometry, saved graphs |
| 4 | **Toolbar run:** When nodes are selected, run **selection** quote only, or always **pipeline** unless explicit “Run selection”? | `CanvasToolbar`, `runQuote`, `runAll` |
| 5 | **Canvas click while connecting:** Wheel **and** cancel on same gesture, or wheel on drop + click-to-cancel only after wheel dismissed? | `useMarquee`, `useWireDrag`, ergonomist |
| 6 | (Advocate optional) **`GeneratePanel_input` on card** vs panel-only? | Scope |
| 7 | (Advocate optional) **Tag storage:** keep `@{script:id}` with display `@title`, or migrate `@{prompt:id}`? | `scriptComposition`, persistence |

**Advocate default if silent:** Prompt language for text-to-Generate; keep `script-gen` for screenplays; reuse **ScriptTagEditor** patterns in Generate composed field; toolbar runs **selection when selection ⊆ runnable paid nodes**, else pipeline.

---

## 6) W10 carry-over (not primary W11 theme)

Listed in `docs/w10-generate/RESULTS.md` “Open (W11)”: real video processing, compare slider, real disk sub-folders, colourise, linked blocks, seed to API, text as Explorer rows, etc. **Separate backlog rows** unless you explicitly fold them into this round.

---

## 7) Suggested implementation order (after §5 answered)

Execute as merge **round** per `PROGRAM.md`. No code until ambiguities **1, 2, 4, 5** (minimum) are decided.

| Step | Who | Deliverable |
|------|-----|-------------|
| 0 | **Evidence** | Before-shots: Generate panel, 9-port card, dangling wire, card Set up vs toolbar — tag `w11-before` |
| 1 | **Graph-engineer** | Shared composed-prompt model in `generatePlan`; script tag unroll aligned with runner; optional list-alignment with `expandPrompt` |
| 2 | **Interface-smith** | GeneratePanel layout; interactive prompt entry; port declutter on card per §5.3 |
| 3 | **Provider-broker** | Single readiness truth: `hasKey`, model labels, retired model — panel, card note, toolbar |
| 4 | **Graph-engineer + ergonomist** | Wire cancel / wheel / add-node completion per §5.5; no regression on U11 pan-freeze scope |
| 5 | **Breaker + accessibilist** | Failure matrix: no key, bad folder, over limit, empty wire, model unavailable |
| 6 | **Steward + guardian** | Diff review; no secret spend paths |
| 7 | **Evidence** | After-shots + compare; **advocate** click-path close-out |
| 8 | **Scribe** | CONTRACT, README, Design, Structure |
| 9 | **Shipwright** | Commit / push on your yes |

**Recommended first build slice once unblocked:** **Step 1 + 3** — `generatePlan` truth (composed prompt preview = runner payload, `hasKey` on card note) without card port layout yet. Proves composition before UI polish and avoids shipping a pretty panel that lies about spend.