# R14 analysis unit — common rules (read FIRST)

Repo /Users/macmax/Desktop/ArsTechnicAI (Next.js 14 + Deno). Ask: docs/r14-assets/DRAFT.md. Load skill_view(name="arstechnicai").
READ-ONLY on source code: write only your own output file(s). No git writes, no npm install, no next build, no new server.

- Dev server (shared): http://localhost:3010 (NEXT_DIST_DIR=.next-r14), log ~/.hermes/cache/scratch/r14-dev3010.log. Never :3002.
- Browser: Playwright MCP (`mcp__playwright__browser_run_code_unsafe` via tool_describe/tool_call, script in a scratch file
  via `filename`). Other agents share that browser and CLOSE contexts: launch your OWN browser inside each script
  (`const b = await page.context().browser().browserType().launch({headless:true, channel:'chrome'})`, close in finally)
  and keep a rebuild script; state lives in the project draft.
- New empty projects show an onboarding overlay — click "Skip tour" first.
- Sandbox project `R14 <role> sandbox` ONLY; never open the user's projects (e.g. "Projet Pelletier").
- NO SPEND: fake `/api/pipeline/generate`, `/api/nb3/run`, `/api/expand/run` and any TTS/voice route with `ctx.route`
  (fulfil success AND failure shapes). Fixtures: pictures via `/Users/macmax/.hermes/tools/ffmpeg-9.0.1-darwin-arm64/ffmpeg -f lavfi`,
  voice samples via `-f lavfi -i "sine=frequency=220:duration=3"` (wav/mp3) into ~/.hermes/cache/scratch/r14/<role>/.
- Store: `window.__arsPipeline.getState()`. Screenshots: artifacts/r14-assets/shots/<role>/.
- Evidence rule: every claim cites file:line or a measured browser result. Opinions marked as such.
- Cleanup: delete your sandbox draft `.ars-data/pipeline-<id>-draft.json`, `held-pictures-<id>.json` and every
  `public/generated/<f>` whose `.<f>.owner.json` names your project id.
- Write your output file within ~12 tool calls and keep appending. macOS has no `timeout`.
- Final answer ≤ 25 lines: output path, top findings with IDs, blockers.
