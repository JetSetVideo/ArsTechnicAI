# R14 build units — common rules (read FIRST, every lane)

Repo /Users/macmax/Desktop/ArsTechnicAI. Spec (binding): docs/r14-assets/PROMPT.md (the approved SPEC). After the core lane: docs/r14-assets/CONTRACT.md (binding).
Load skill_view(name="arstechnicai") before anything; it holds every recipe and pitfall below in detail.

## Tooling (Mac)
- Dev server shared, already running: http://localhost:3010 (NEXT_DIST_DIR=.next-r14), log ~/.hermes/cache/scratch/r14-dev3010.log. Never start another server, never touch :3002, never `next build`, never `npm install`.
- Types: `cd /Users/macmax/Desktop/ArsTechnicAI && deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json | grep -c "error TS"` — baseline **417**; never raise it (check your own files: `| grep -E "film|<yourfile>"`).
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run <file>`. vitest env = node + mock window, NO document.
- macOS has no `timeout` command; zsh does not word-split unquoted vars; the terminal tool rejects `&` (use background=true).
- After each edit: `curl -s -o /dev/null -w "%{http_code}" http://localhost:3010/home` and grep the dev log for `Syntax Error|Module not found` before browser checks. Editing a lib/** file full-reloads the workshop and leaves an EMPTY canvas — reopen the project.
- No git writes (commit/stash/checkout/add/reset). Edits with patch tool: re-read, small exact-string patches, never rewrite shared files.

## Browser walks
- Playwright MCP (`mcp__playwright__browser_run_code_unsafe` through tool_describe/tool_call, script in a scratch file via `filename`). Other agents share that browser and close contexts: launch your OWN browser per script (`page.context().browser().browserType().launch({headless:true, channel:'chrome'})`, close in `finally`), keep a rebuild script; state lives in the project draft. New empty projects show an onboarding overlay: click "Skip tour".
- Sandbox project `R14 <lane> sandbox` only. No spend: fake `/api/pipeline/generate`, `/api/generate`, `/api/nb3/run`, `/api/expand/run`, `/api/audio/*` and any new TTS route with `ctx.route` (success AND failure shapes). Fixtures: ffmpeg lavfi pictures; voices via lavfi sine or macOS `say -o x.aiff` + ffmpeg. Never call a real TTS/voice provider. `/api/video/create` is local ffmpeg = free; real tiny exports are allowed, delete outputs.
- Store handle: `window.__arsPipeline.getState()`. `addNode(type,{at})` returns the NODE (use `.id`).
- Cleanup at the end: delete your sandbox draft `.ars-data/pipeline-<id>-draft.json` + `held-pictures-<id>.json` and every `public/generated/<f>` whose `.<f>.owner.json` names your project id. Never touch other projects.
- Screenshots: artifacts/r14-assets/shots/<lane>/.

## Quality bar
Precise UI wording from the SPEC vocabulary; icon-only controls have aria-label + title naming action + shortcut; declarations ordered props → selectors → derived → handlers → effects → render; no dead code; unrequested behaviour unchanged. Menus inside clipped containers are portaled. `aria-disabled` instead of `disabled` on focused buttons. Esc inside popovers stops propagation. Every user action has its own history label.

## Handoff + final answer
Append done/next/exact commands to artifacts/r14-assets/<lane>/HANDOFF.md after every major step (you may be cut off ~18 min in).
Requests for files you do not own → artifacts/r14-assets/<lane>/proposals.md as anchor → replacement. Final answer ≤ 25 lines: files changed, tests added + result, tsc count, measured proofs (IDs F-xx), open items for other lanes.
