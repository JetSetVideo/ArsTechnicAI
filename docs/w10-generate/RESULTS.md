# W10 — Hand-built generation workflows: results

**Process:** founder ask → 4 user agents (Claire restorer, Malik comic artist, Ana filmmaker, Jun shop owner) walked
their job in the app and wrote needs → architect feasibility map → frozen BRIEF → core lane → 4 build lanes (import,
authoring, generate, workflows) → 4 judges (3 user re-walks + critic) → 3 fix lanes (safety, fidelity, reuse) → parent
integration. All AI calls in tests and walks were mocked or blocked: $0 spent. Reports: `docs/w10-generate/reports/`.

## Built
| Node / feature | What the user gets |
|---|---|
| **Import** (`import`) | One node for pictures, folders, video, audio, documents (txt/md/csv/pdf text read), 3D. Card: file name, kind chip, counts, "skipped N (why)", px size, 🔒 original kept (master bytes kept; model copy ≤ 4096 px). Mixed folder → one Import per kind, grouped. 6 old import nodes hidden but still load. |
| **Prompt** (`prompt`) | Hand-written text + Avoid; `{variables}` become inputs (text or a Character); list variables `bg = white \| marble` multiply runs; "Improve with AI" only on request, shown as an accept/reject diff. |
| **Sketch** (`sketch`) | Hand drawing: brush, line, eraser, width 1–64, opacity, colour + eyedropper, undo/redo, clear, picture underlay, ratio lock (never stretched), thirds/safe-frame guides; role guide (default) or ink; saved as files. |
| **Annotate** (`annotate`) | Numbered regions (box, lasso, brush) with instruction, kind (change / keep exactly / move-scale to target), strength, optional character; never baked; masks built per batch item. |
| **Generate** (`generate`) | Image or Text mode; inputs prompts, pictures with roles, sketch, annotated picture, characters (main + up to 3 model-sheet refs), documents (paired by file-name prefix), style, palette. Batch = sets × list values × count. Name template (`{sku}_{bg}`, `{v}` = next free version) + folder (project folder by default; other folders owner-only, system folders refused before paying). Price on the button, confirm above the limit (focus on Cancel), "Run first item", input checks, "Show exact prompt", resume after error without re-paying. |
| **Character** | Holds model-sheet pictures; card shows avatar + "N refs"; feeds Generate, Prompt variables and Character & expression. |
| **Run pipeline** | Prices the whole run first, one confirm above the limit, skips done-and-unchanged paid nodes, disabled while a node runs; no double runs. |
| **Custom workflows** | Group tools → Save as workflow (name, exposed ports, keep values); disk `.ars-data/workflows`; in Add node, the wheel and the Workflows picker; inserted in free space with groups/layout; shot numbers count up per copy; prompt wording kept as the recipe ("Clear prompt text too"). Starters: Restore an old photo · Fix a character in panels · Shot from prompt + ref + sketch · Shop pack. Old whole-canvas snapshots renamed "Saved versions". |
| **Groups** | Cards dragged into a plate join it, dragged out leave it (one undo). |
| **Honesty** | Video nodes say "Plan only — no video processed" and refuse with no input. "Uses 1 of N pictures" on Edit nodes. Search speaks the users' words (restore, product, alt text, pose…). |

## Judges → fixes
Judge scores before fixes: Claire 2 met / 5 partly / 3 not (W11 scope), Malik 1/6/3, Ana 3/5/2, Jun 4/5/1. Critic: 3 money
failures (Run pipeline with no total, double runs, paid-then-refused saves) — all fixed and tested (`w10-safety`), plus
Enter-spends confirm, PDF decompression bomb, junk legacy versions. Fidelity fixes: starters run out of the box, per-item
masks, doc pairing, `{v}`, lineage names, original master, Explorer row per output, whole pictures on cards. Reuse fixes:
character pictures, `{character}` wire, drop into group, shot counter, unstretched sketch, readable Annotate cards.

Gates: vitest 95 files / 1568 tests; tsc 421 (baseline 423).

## Open (W11)
Real video processing (decode, fps conform, stabilize, deflicker, frame repair); compare slider / contact sheet; real
sub-folders (library is flat today — `shop/` is saved as the `shop-` prefix and the preview says so); colourise / faithful
colour restore; linked block copies; seed sent to Gemini (`/api/pipeline/generate` ignores it); text outputs as Explorer
rows; Character & expression runner using its characters input; non-owner "other folder" checked before paying; the other
agent's one-line changes in `artifacts/w10-generate/for-other-agent.md` (drop on canvas still creates the old picture import).
