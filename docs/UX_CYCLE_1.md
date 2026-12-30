# App-wide UX improvement cycle 1 — 2026-12-30

## Scope and baseline

Reviewed 116 page entry files (including root and dynamic routes) at commit `5e112cd148a8b1b3ae6ce9b1294b95e46685924a`, and 47 directly imported page components. This is a source inventory and targeted source review, not a claim that every page was visually tested. Prior authenticated mobile/desktop audit: [run 52707550799](https://github.com/malik-murray/levelup-platform/actions/runs/52707550799), 164/174 navigation checks passed, 162/172 static authenticated design views inspected; 30/30 Finance navigation checks passed, but 30 cramped, 25 dense and 6 unnamed-control view findings. Dynamic routes, alternate/public routes and populated-data states need purpose-built fixture flows.

| Section | Page entry files |
|---|---:|
| auth | 1 |
| career | 2 |
| coming-soon | 1 |
| dashboard | 1 |
| emotions | 3 |
| finance | 17 |
| fitness | 22 |
| goals | 1 |
| guest | 5 |
| habit | 15 |
| home-search | 1 |
| landing | 1 |
| levelupos | 12 |
| login | 1 |
| markets | 6 |
| newsfeed | 2 |
| onboarding | 1 |
| preview | 7 |
| reflection | 1 |
| resume | 6 |
| root | 1 |
| score-analysis | 1 |
| settings | 1 |
| sports-betting | 1 |
| todo | 1 |
| trends | 4 |
| upgrade | 1 |

## First implemented batch

- Consistent shell header with dashboard action in-flow instead of overlaid on content; the fallback global button remains on pages without that header. Desktop uses the existing sidebar rather than a redundant mobile drawer trigger. Keyboard focus is visible and reduced-motion scrolling respects system preferences.
- Finance (all 17 source routes) and Markets (6 source routes) use a responsive named navigation with visible primary destinations, 44px minimum targets, active links, and accessible More disclosure for secondary Finance routes. Markets Agent is directly discoverable. Existing Finance destinations and nested route highlighting remain available.
- Finance overview: reporting month selector is above data, remove redundant decorative heading and badge, show a compact two-column overview on phones with charts preserved, and give cards and currency values room to wrap. No financial calculations or transaction mutations changed.
- Habits: explicit missing-draft recovery screen for category, color and icon pickers; loading remains distinct from missing draft; shared habit shell integrates dashboard link and semantic title. Valid stored-draft selection remains intact.
- 146 explicit accessible field names based on existing visible field labels or directly verified field purpose in Finance, résumé, fitness, habits, to-dos, news, and authentication forms. No new data collection.

## Release verification

Do not merge on the basis of source inspection alone. Verify exact-commit Vercel Preview, compare application lint/test/build against current main, run shared trusted live QA on 390px mobile and 1440px desktop only with isolated synthetic credentials and external integrations disabled. Test Finance More and navigation aliases, keyboard focus, month change, habit picker with and without draft, and accessible labels. Review populated and empty states; verify intentional redirects separately. No production data or paid AI calls are needed for UX inspection.

## Next batch

- Review all dense and small-target findings on realistic populated fixtures (Finance transactions/budgets and agent command centers first). Do not disable validation or remove core capabilities to improve a heuristic.
- All remaining dynamic and public/alternate route flows require explicit fixture coverage. Do not equate a source file count with visual coverage.
- Coordinate rather than overwrite PR #49 (Development), #68 (agent timing and UX audit), and #61 (Dashboard plan labels). A concurrent agent is doing character artwork; avoid duplicate designs.


## First exact-candidate live results (2026-12-30)
Run #94: https://github.com/malik-murray/levelup-platform/actions/runs/52713742300 (head 99aedfc13585cf1fdd15f8fe7b2db7620b417918). Mobile/desktop navigation 172/176; Finance 30/30; 170/174 visual entry scans. Four failures were precisely two routes on two viewports: intentional /habit/today canonical redirect and /resume without synthetic profile. On 162 comparable page views flag counts decreased from 186 to 136 (-26.9%): unnamed 29→15, cramped 51→21, dense 98→92, copy 4→4, depth 4→4. Flags are heuristic, not defects. QA #78 adds strict canonical destination assertion and excludes duplicate alias from visual view counts. Synthetic QA resume profile then added (only isolated account; no production). Chief companion navigation/cooldown changes integrated for a single exact candidate with isolated schedule fixtures. Static coverage excludes 11 dynamic and 19 alternate/public/prerequisite routes. No claim of every app workflow until all separately tested.

Follow-up high-priority accessibility improvements: 42 additional verified accessible names for the remaining flagged route families (Finance upload and transaction workflows; weekly planning; dashboard priorities/to-dos; Reflection; résumé; Score Analysis menu; Settings and reminder controls). Total 188 new explicit names across the two batches. Exact combined release candidate must run trusted `full-ux-chief-preview` after QA #79; this includes the 87 static authenticated entry routes, alias verification and a read-only Chief cooldown/deep-link feature check in both viewport classes. Synthetic QA database only. The 11 dynamic and 19 alternate/public entry routes remain a stated separate coverage gap.
