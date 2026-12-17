# R15 build lanes — common rules (read FIRST)

Repo /Users/macmax/Desktop/ArsTechnicAI. Load skill_view(name="arstechnicai") first (recipes + pitfalls). Binding: docs/r15-character-flow/SPEC.md
(decisions D1–D10, acceptance table, ownership). Background: CARTO.md (root causes per ID, file:line, tests that pin behaviour), HISTORY.md
(principles, user rules, glossary — reuse its exact UI words), before-shots artifacts/r15-character-flow/shots/before/INDEX.md.

- Edit ONLY your lane's files (SPEC lanes table). Anything else → artifacts/r15-character-flow/<lane>/proposals.md as exact anchor →
  replacement (parent applies). Shared files: patch tool with exact strings, never rewrite. No git writes.
- Gates: `cd /Users/macmax/Desktop/ArsTechnicAI && deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json | grep -c "error TS"`
  (417 baseline; add 0 in your files) and `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib` (all green; your new
  tests in tests/lib/r15-<lane>.test.ts; when you change behaviour a test pins, update that test in the same change and say why).
  Other lanes run concurrently — a failure in THEIR file mid-wave is theirs; re-run before your final answer.
- Dev server http://localhost:3010 (shared; log ~/.hermes/cache/scratch/r14-dev3010.log). Never :3002, never start servers, never next build,
  never npm install. After edits: curl /home = 200 and grep the log tail for `Syntax Error|Module not found`.
- Browser proofs: Playwright MCP (`mcp__playwright__browser_run_code_unsafe`, `filename` = script in ~/.hermes/cache/scratch/r15/<lane>/),
  launch your OWN browser per script (headless, channel 'chrome'), close in finally; fake EVERY paid route with ctx.route
  (/api/pipeline/generate, /api/generate, /api/nb3/run, /api/expand/run, /api/audio/*, /api/voice/tts) and count calls; use
  `click({force:true})` when proving a guard (Playwright waits on aria-disabled). Sandbox `R15 <lane> sandbox`; at the end delete its
  .ars-data draft + held-pictures and every public/generated file whose `.<f>.owner.json` names it. Shots → artifacts/r15-character-flow/shots/<lane>/.
- Quality bar: the user tests MOUSE-ONLY at 1440×900 and 1280×720; exact, plain wording (no internal ids/jargon); keep the workshop look
  (`.tbtn`, gradient `.runBtn`, opaque menus); icon-only controls have aria-label + title; targets ≥ 24 px; text ≥ 11 px at 100 %;
  aria-disabled not disabled on focusable buttons; Esc in popovers stops propagation; every user action = one undo step with its own label;
  no spend without price + confirm where the SPEC says so.
- Append done/next/commands to artifacts/r15-character-flow/<lane>/HANDOFF.md after each major step (you may be cut off).
- Final answer ≤ 25 lines: per ID fixed/partial (measured proof), files, tests + result line, tsc count, proposals.
