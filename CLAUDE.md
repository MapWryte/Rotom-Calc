# Rotom-Calc

Single-file HTML app — a Champions-format Pokémon draft calculator and battle
planning tool (damage calc, benchmarks, stat comparison, type matchups). All
logic is client-side JS embedded directly in `index.html`. No build step, no
bundler, no server-side code.

## Repo layout

```
index.html              — the entire app (HTML + CSS + JS, one file)
playwright.config.js     — Playwright config, loads index.html via file://
showdown/                — the Showdown version (see below); has no copy of the calculator
showdown-userscripts/rotom-calc-live.user.js — puts it inside Showdown and Drafteon
tests/helpers.js         — gotoApp() navigation helper
tests/rotom-calc.spec.js — the test suite
package.json / package-lock.json
.gitignore               — excludes node_modules/, test-results/, playwright-report/, desktop.ini
Archive/                 — not currently tracked in git (untracked, intentionally left out so far)
```

## Testing — a Playwright harness already exists here

**Do not scaffold a new test setup from scratch.** `playwright.config.js` and
`tests/` are already committed. Read `tests/rotom-calc.spec.js` before writing
new tests, both to match its style and to avoid duplicating existing coverage.

Setup (only needed once per machine):
```powershell
npm install
npx playwright install chromium
```

Run tests:
```powershell
npx playwright test
```

The app is loaded via `file://` (see `tests/helpers.js` — `gotoApp()`), not a
dev server, since it's a single static file with no relative asset fetches. If
assets are ever split out of `index.html`, this will need to switch to a real
`webServer` + `baseURL` setup, since `file://` pages can't fetch relative
resources under Chromium's default security model.

## The Showdown version (`showdown/`)

`showdown/index.html` fetches the main `index.html` when it opens, adds
`live.js` and `live.css` at the points listed in `hooks.js`, and shows the
result. So calculator, data and interface changes in the main file reach it
with no second edit and no build step.

- Change calculator features in the main `index.html`. Change battle-following
  behaviour in `showdown/live.js`.
- If an edit to `index.html` touches a line quoted in `hooks.js`, the test
  "every hook still matches index.html" fails and names it. Update that hook.
- It reads the saved session but must never write it.
- It needs a web server (GitHub Pages); it can't open from `file://`.
- Speed ranges come from replaying the battle log (`liveReadLog`, `liveSolveSpeed`
  in `live.js`). Turn order that priority, Encore, Quick Claw etc. could explain
  is skipped, so a range may be wide but should never be wrong.
  `tests/fixtures/speed-battles.json` holds battles from Showdown's own engine
  with each Pokémon's true Speed to check that.
- The Speed order row (`liveSpeedOrder`) ranks both teams without boosts or field
  effects. It counts a Choice Scarf only once it is known or proven.
- A team built in a battle reaches the main version only through the userscript's
  inbox: the panel sends an export, and the main page asks before importing it.
- `tests/showdown-live.spec.js` covers it, including a check that both versions
  give the same damage.

## Known gotchas

- **The "Benchmarks" nav tab is intentionally hidden at runtime.** The app has
  a `UNIFIED_DC_BM` build flag; when set, the standalone Benchmarks button
  (`.tab-btn[data-tab="bench"]`) is hidden via `style.display = 'none'` and its
  functionality is folded into the Damage Calculator tab as a sub-tab instead
  — the Calculator button's label also changes to "Calculators" in that case.
  This is expected app behavior, not a bug. A test asserting all 5 nav buttons
  are visible will fail for this reason (see the two tests at the top of
  `tests/rotom-calc.spec.js` that document and test this explicitly).
- **PowerShell on this machine is Windows PowerShell 5.1, not pwsh 7+.**
  `&&` command chaining is NOT valid syntax here and will throw a parser
  error. Use separate lines or `;` instead.
- **`claude` CLI PATH:** native install puts `claude.exe` in
  `C:\Users\mpanz\.local\bin`, which may need to be added to the user PATH
  manually and the terminal restarted before `claude` is recognized as a
  command.
- Git identity (`user.name`/`user.email`) is already configured globally on
  this machine — no need to reconfigure per-repo.

## Conventions

- Don't rename working variables or introduce new ones unprompted — match
  existing naming/structure when editing `index.html`.
- Keep test IDs/selectors matched to the actual DOM (`#pasteMine`,
  `#importMine`, `#countMine`, etc.) rather than inventing new hooks — the app
  wasn't built with test IDs in mind, so tests target real production
  selectors.
