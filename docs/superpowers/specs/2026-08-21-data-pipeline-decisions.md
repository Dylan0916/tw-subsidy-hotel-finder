# 資料管線：執行期決策紀錄

本檔是 subagent-driven 執行過程的 ledger 原文，保留而非刪除，因為其中的 ruling
是前端 plan 的輸入。每一條 ruling 都記錄了當時的決定、理由，以及判斷錯誤的代價。

來源：`.superpowers/sdd/2026-08-21-data-pipeline/progress.md`
分支：`feat/data-pipeline`，31 個 commit，2786991..e70b14f

---

# SDD ledger — plan: docs/superpowers/plans/2026-08-21-data-pipeline.md

Spec: `docs/superpowers/specs/2026-08-21-subsidy-hotel-finder-design.md` (reachable)
Branch: `feat/data-pipeline` (branched from `main` at 2786991)

## Pre-flight scan

### Cross-task rows (tasks sharing a file or interface)

| A | B | A produces | B consumes | Finding |
| --- | --- | --- | --- | --- |
| T1 | T4 | `PromoTag` | `PromoTag` | OK |
| T1 | T5 | `ScrapedRow` | `ScrapedRow` | OK |
| T1 | T8 | `Kind`, `ScrapedHotel` | both | OK |
| T1 | T9 | `OpenDataHotel` (17 fields) | returns all 17 | OK |
| T1 | T10 | `HotelDetail` | sets every field | **FIXED (F1)** — `parkingSpaces` was absent |
| T1 | T11 | `Meta`, `HotelDetail` | reads `totalHotels`, `matched` | OK |
| T1 | T12 | `IndexEntry` (13), `Meta` (6) | returns 13 / 6 | OK |
| T2 | T10 | `isOffshore(city, town)` | same signature | OK |
| T3 | — | `calcSubsidy` | no pipeline consumer | **RULED (R1)** |
| T4 | T10 | `parsePromoTags(string)` | same signature | OK |
| T5 | T8 | `parseListing(html)` | same signature | OK |
| T6 | T8 | `parseDistricts`, `CITIES` | both | OK |
| T7 | T8 | `mapWithConcurrency`, `withRetry` | both | OK |
| T8 | T13 | `crawlAll`, `createHttpFetcher` | both | OK |
| T9 | T13 | `fetchOpenData` | same | OK |
| T10 | T13 | `joinHotels` | same | OK |
| T11 | T13 | `checkHealth` | same | OK |
| T12 | T13 | `buildIndex`, `groupByCity`, `buildMeta` | all three | OK |
| T9 | T12 | `OpenDataHotel.parkingSpaces` | `hasParking` used `facilities` only | **FIXED (F1)** — real defect |
| T13 | T14 | `data/*.json` | commits `data/` | OK |
| T1 | T13 | `.gitignore` | T13 asserts `data/` not ignored | **FIXED (F2)** — `bun init` clobbers it |

No two tasks write the same source file.

### Per-task self-consistency rows

| Task | Tests vs code it specifies | Files created vs later touched | Finding |
| --- | --- | --- | --- |
| T1 | fixture counts asserted non-zero and under 100 | `.gitignore` overwritten by `bun init`; stray `index.ts` | **FIXED (F2, F3)** |
| T2 | 9 tests, all branches of both sets | none | OK |
| T3 | 11 tests; verified 800/1200, 1000/1500, 3200, 3700, rate-cap, headroom pick | none | OK |
| T4 | 12 tests; order-stability test matches `filter` over declared order | none | OK |
| T5 | 13 tests; regex lazy `</td>` stop verified against real markup | none | OK |
| T6 | 6 tests; `CITIES` length 22 and 臺 spelling both asserted | none | OK |
| T7 | 10 tests; `rejects` assertions awaited | none | OK |
| T8 | 10 tests; `>= RESULT_LIMIT` boundary tested at 99 and 100 | none | OK |
| T9 | 11 tests; `fetch.ts` intentionally untested (thin IO) | none | OK |
| T10 | 22 tests after F1; all three fallback layers covered | none | OK |
| T11 | 10 tests; both thresholds tested on and over the line | none | OK |
| T12 | 13 tests after F1 | none | OK |
| T13 | no unit tests (orchestration); verified by real run in Step 4 | asserts `.gitignore` | OK |
| T14 | verified by `workflow_dispatch` and a deliberate health-check failure | none | OK |

### Fixes applied to the plan before execution

- **F1 — `hasParking` was derived from the wrong field.** `ServiceInfo` carries no parking data. Real sample: 長榮鳳凰酒店 has `ParkingSpaces: 120` while `ServiceInfo` is only `無線網路,,,,,自行車友善旅宿`, so a hotel with 120 spaces would have been reported as having none. `HotelDetail` now carries `parkingSpaces`, `toDetail` populates it, and `hasParking` reads it first with the facilities keyword as a fallback. Tests added in T10 (2) and T12 (1).
- **F2 — `bun init` overwrites `.gitignore`.** The repo's `.gitignore` carries `.env` protection. T1 now backs it up, restores it, and verifies `.env` is still ignored and `data/` is not.
- **F3 — `bun init` generates an unused `index.ts`.** T1 now deletes it and asserts `git status` is clean of it.
- Lockfile naming: T1's commit step now tolerates both `bun.lock` and `bun.lockb`.

### Rulings

Ruling (R1): Task 3 (`lib/subsidy/calc.ts`) has no consumer inside this plan. Keep it in this plan anyway. Why: spec §7 defines the calculation as a pipeline-layer pure function and spec §11 places it in `lib/` precisely so both the pipeline and the frontend can use it; the frontend plan is its consumer. Deferring it would move the highest-risk money-arithmetic out of the branch that has the test fixtures and the review attention. Cost if wrong: one exported function ships a plan earlier than needed, and a reviewer may raise it as unused code, which I will adjudicate rather than pre-empt.

Ruling (R2): Work proceeds on branch `feat/data-pipeline` in the main checkout rather than a separate git worktree. Why: the repo was initialised in this session, has two commits, no remote, and no other work in flight, so there is nothing to isolate from; a worktree would need its own `bun install` for no benefit. Cost if wrong: if parallel work on this repo starts later, this branch would need moving into a worktree, which is a `git worktree add` away.

## Progress

Plan fixes F1..F3 committed as 4d56353. BASE for Task 1 = 4d56353.
Task 1: dispatched (sonnet) — 專案骨架、lib/types.ts、fixtures.

Ruling (R3): `bun init` also generated `CLAUDE.md` and `README.md`, which Task 1 left untracked. Moved both out of the repo into the session scratchpad rather than deleting them. Why: a repo-root `CLAUDE.md` becomes standing instructions for every future Claude Code session in this project, and Bun's generated version contradicts the approved design directly, mandating `Bun.serve()` with HTML imports and stating not to use vite, while spec §11 chose Next.js static export. The generated `README.md` instructs `bun run index.ts`, a file Task 1 correctly deleted. Neither appears in the plan's file structure. Cost if wrong: two boilerplate files need restoring, and both are preserved at `<scratchpad>/bun-generated-*.md` plus regenerable via `bun init`.

Ruling (R4): Task 1 flagged that the brief's `tsconfig.json` omits `resolveJsonModule`. No change. Why: no test or source file in this plan imports JSON through TypeScript. Both fixture readers use Bun's runtime API (`Bun.file(path).json()` in Task 9, `Bun.file(path).text()` in Task 5), which needs no compiler flag. Cost if wrong: a later task that adds a real JSON import fails typecheck and the flag gets added then, a one-line change.

Task 1: implementer reported DONE_WITH_CONCERNS (commit 25a28de). Controller verified commit contents, `.gitignore` integrity, and fixture row counts 75/55/72 independently.

Ruling (R5): Task 1 review raised one Important plan-mandated finding: the brief's Step 5 prose promised a promo cell containing emoji, `<br>` and a URL together, but no single fixture row carries all three. Accept the fixture as committed; amend the plan's prose instead. Why: I checked the three Task 5 assertions that read this fixture, and each targets a row that carries what it needs (`br`-to-newline against 新艾米渡假會館 which has two `<br>`; entity decoding against 小琉球船屋 which has `&amp;`; emoji preservation against 新艾米渡假會館). No planned test requires the three in one cell, so the reviewer's predicted downstream failure does not arise. The prose was a loose summary of a four-row fixture, so the plan now states the per-row boundary table explicitly. Cost if wrong: if a later parser test genuinely needs all three in one cell, one fixture row gains an emoji, a one-line change.

Task 1: minor (deferred): package.json `"module": "index.ts"` is bun-init residue pointing at a deleted file.
Task 1: minor (deferred): tsconfig `types: ["bun-types"]` resolves transitively while package.json declares `@types/bun`; typecheck depends on a hoisted package rather than a direct dependency.
Task 1: minor (deferred): tsconfig omits `resolveJsonModule` (see R4); only bites if a later task switches to a TypeScript JSON import.
Task 1: complete (commits 4d56353..25a28de, review clean, 3 minors deferred)

Ruling (R6): Tasks 2 and 4 dispatched as one batch (haiku), Task 3 will get its own dispatch and its own review. Why: Tasks 2 and 4 are the same shape (one pure function plus its test file, complete code given in the brief, no shared files, no interdependency), so batching saves a dispatch and review cycle without blurring the review surface. Task 3 is the money arithmetic that spec §13 ranks highest priority, so it keeps a dedicated reviewer rather than sharing attention with two simpler diffs. Cost if wrong: a finding in either batched task makes the fix round cover both files instead of one.
Tasks 2+4: dispatched (haiku), BASE 12e6ae7.
Tasks 2+4: implementer DONE (commits 75633e3, f0f7e64; 21/21 tests, typecheck clean). Review dispatched (sonnet), BASE 12e6ae7 HEAD f0f7e64.
Tasks 2+4: minor (deferred): parsePromoTags has no test for whitespace-only input (the `.trim()` guard handles it, but the branch is untested).
Tasks 2+4: minor (deferred): offshore uses a `${city}|${town}` string key rather than a tuple structure; safe because Taiwanese administrative names never contain `|`, noted in case the pattern is copied to less constrained input.
Tasks 2+4: complete (commits 12e6ae7..f0f7e64, review clean, 2 minors deferred)
Task 3: dispatched (haiku), BASE f0f7e64.
Task 3: implementer DONE (commit 09fc4ca; 11/11 in file, 32/32 suite, typecheck clean). Review dispatched on opus (raised a tier above the other task reviews because this is the money arithmetic that spec §13 ranks first), BASE f0f7e64 HEAD 09fc4ca. Reviewer instructed to hand-trace nine inputs independently and to probe six inputs the brief's tests do not cover.

Ruling (R7): Task 3 review raised one Important plan-mandated finding: `calc.ts`'s header comment promises 平日 and 連續入住 enforcement that its dateless `nights: 1 | 2` input cannot deliver, so a caller passing a Friday plus Saturday stay gets 2000 where the programme sanctions 0. Fix by narrowing the comment to state the precondition explicitly, not by adding dates to the input type. Why: enforcing 平日 needs a calendar of the four excluded long-weekend ranges that spec §7.1 assigns to the UI layer, and pushing that into a pure arithmetic function would give it a dependency on date handling it was deliberately designed without. The precondition has to be written down before the caller exists, and the caller is in the frontend plan. Cost if wrong: the frontend author reads a documented precondition instead of a type-enforced one, so a careless caller could still pass unfiltered nights; mitigated by carrying this into the frontend plan as an explicit requirement (see carry-forward below).

Ruling (R8): The Minor finding about the undocumented tie-break (`value > bestValue` keeps the earlier night on equal headroom) is folded into the same fix round, against the normal rule that minors never enter the loop. Why: it edits the same comment block the Important finding requires editing, so it costs nothing extra and avoids touching this file a second time. Cost if wrong: one extra comment clause in a fix diff.

CARRY-FORWARD to the frontend plan: `calcSubsidy` has an unenforced precondition. Its caller MUST filter to 平日 (週日至週四) and exclude the four announced long weekends (9/25-9/28, 10/9-10/11, 10/24-10/26, 12/25-12/27), and MUST pass only consecutive qualifying nights. The frontend plan needs a task that owns this filtering with its own tests.

Task 3: minor (deferred): no validation of `nightlyRate`; a negative rate yields a negative discount and an undefined rate propagates NaN silently. Zero production callers today; the guard belongs at the future call site, and `priceLow: number | null` is the likely feed.
Task 3: minor (deferred): `applyBirthdayVoucher` returns its argument array by reference when no night can take the voucher, a slight loosening of the 所有轉換回傳新物件 constraint. No aliasing risk since the array is created locally and has not escaped.
Task 3: minor (deferred): `(index + 1) as 1 | 2` at calc.ts:45 is an unsound cast, blocked by the input type and zeroed by `caps[index] ?? 0`.
Task 3: fix round 1/5 dispatched (resume original implementer), FIX_BASE 09fc4ca. Findings sent: the Important precondition comment (R7) plus the folded tie-break clause (R8).
Task 3: fix round 1/5 (2 addressed, 0 open; commits 09fc4ca..9a1dfb8). Re-reviewer confirmed no executable line changed and the dash rule held in the added prose.
Task 3: complete (commits f0f7e64..9a1dfb8, review clean, 3 minors deferred, 1 carry-forward to the frontend plan)
Tasks 5+6: dispatched (haiku), BASE 9a1dfb8.
Tasks 5+6: implementer DONE (commits 1e44d0f, 7663869; 19 new tests, full suite 51/51 across 5 files, typecheck clean). Controller independently confirmed no file under tests/fixtures/ appears in the diff. Review dispatched (sonnet), BASE 9a1dfb8 HEAD 7663869; reviewer asked to trace every regex independently and to probe four uncovered inputs including a promo cell containing a literal `</td>`.

Ruling (R9): Tasks 5+6 review raised one Important plan-mandated finding, and it is a genuine plan defect rather than a documentation gap. `FIELD_PATTERN` anchors on the generic `me-1"></i>` icon suffix and then assigns address, landline and mobile positionally. Fix by anchoring each field to its own icon class instead of adding a comment about the positional assumption. Why: the plan's stated safety net ("結構一改變就會解析出 0 筆，由 Task 11 的健康檢查擋下") is false for this failure mode. A field inserted between the phone and mobile divs keeps the row count non-zero while shifting every phone value by one, so Task 11's health check cannot catch it. I verified the anchoring is available and unambiguous: in `listing-yilan-jiaoxi.html` the classes `fas fa-map-marker-alt me-1`, `fas fa-phone-alt me-1` and `fa-solid fa-mobile-screen-button me-1` each occur exactly 75 times, once per row. The same grep confirmed the reviewer's empirical finding, `fas fa-external-link-alt me-1` occurs 33 times and is the spurious fourth match the current pattern picks up. Anchoring removes the spurious match and converts a silent-wrong-data failure into an empty-field failure that the health check can see. Chose this over strengthening Task 11 with a phone-format check because fixing the parser removes the failure mode entirely, whereas a downstream sanity check only detects it after the fact. Cost if wrong: three anchored patterns are more verbose than one generic one, and if the government ever changes an icon class the affected field goes empty rather than shifting, which is the failure direction I want.

Note: the plan's Task 5 Step 3 code block is superseded by this fix. A future resume must take the committed `scripts/scrape/parse.ts` as authoritative over the plan's block for `FIELD_PATTERN` and `parseRow`.

Tasks 5+6: minor (deferred): `districts.ts` PLACEHOLDER filter is dead code against real data; 請選擇 only ever appears as `o.text`, never `o.value`, and the empty-string filter already covers it.
Tasks 5+6: minor (deferred): the districts "should not return duplicates" test is tautological against the only fixture used, which contains no duplicate values.
Tasks 5+6: fix round 1/5 dispatched (resume original implementer), FIX_BASE 7663869.
Tasks 5+6: fix round 1/5 (1 addressed, 0 open; commits 7663869..c9b6481). Re-reviewer ran both new tests against the pre-fix implementation: the reorder test fails on old code and passes on new, so it genuinely pins the fix; the extra-icon-div test passes on both, so it is a forward regression guard rather than evidence of this fix.
Tasks 5+6: minor (deferred): the "extra icon div" test at parse.test.ts:28-41 also passes against the pre-fix positional implementation, so it does not discriminate old from new behavior. Kept as a forward regression guard.
Tasks 5+6: complete (commits 9a1dfb8..c9b6481, review clean, 3 minors deferred)

Ruling (R10): Tasks 7 and 9 dispatched as one batch (haiku); Task 8 keeps its own dispatch and review. Why: Task 7 (`scripts/util/concurrency.ts`, `scripts/util/retry.ts`) and Task 9 (`scripts/opendata/normalize.ts`, `scripts/opendata/fetch.ts`) are independent of each other, touch no shared file, and both are complete-code transcriptions. Task 8 owns the 100-row truncation guard, which is the plan's central safety mechanism against silently incomplete data, so it gets a dedicated reviewer rather than sharing attention. Task 7 lands before Task 8 as required, since Task 8 imports both of Task 7's helpers. Cost if wrong: a finding in either batched task makes the fix round cover two modules instead of one.
Tasks 7+9: dispatched (haiku), BASE c9b6481.
Tasks 7+9: implementer DONE (commits 8e75102, 0fdada5; 21 new tests, full suite 74/74 across 8 files, typecheck clean, concurrency tests re-run 3 times for flakiness). Controller independently confirmed no fixture appears in the diff. Review dispatched (sonnet), BASE c9b6481 HEAD 0fdada5; reviewer asked to reason about the async logic independently (shared-index races, escaped rejections, trailing backoff) and to give a plain judgment on CI flakiness of the millisecond-scale timing tests.

Ruling (R11): Tasks 7+9 review raised one Important plan-mandated finding: `toNullableNumber` gates on `typeof value === 'number'`, so if open data ever emits coordinates or prices as numeric strings the value is silently nullified. I checked the real feed before ruling: all 15,671 records have `PositionLat`, `PositionLon`, `LowestPrice`, `CeilingPrice`, `TotalRooms`, `HotelStars` and `ParkingSpaces` as proper JSON numbers, coordinates are present on 100% of records, and no record has a latitude of 0. So the finding is not a live defect. Decision: do NOT add string coercion to `toNullableNumber`, and do NOT open a fix round on Tasks 7+9. Instead add a fifth health-check gate to Task 11, which was not yet dispatched, failing the job when more than 5% of matched hotels lack coordinates. Why: coercing a string would silently absorb a format change rather than surfacing it, whereas the rest of this plan's design deliberately fails loud and preserves the previous day's data. The real gap the reviewer exposed is that nothing anywhere checked coordinate presence, so a format change would have emptied the map while the unmatched ratio stayed clean. Cost if wrong: a genuine future gov data gap above 5% fails the job and needs the threshold revisited, which is a one-constant change.

Plan and spec amended in commit 1242b4b: health check gate 5 added with three tests (Task 11 expected count is now 13, not 10), and the Task 5 preamble's claim that any structural change yields 0 rows was corrected, since a field insertion shifts values while keeping the count non-zero. Task 11's brief re-extracted after the amendment.

Tasks 7+9: minor (deferred): `fetch.ts` "zip 缺少 HotelList.json" error does not distinguish a truly absent entry from a case-changed one.
Tasks 7+9: minor (deferred): `withRetry` with `attempts <= 0` throws the initialization placeholder rather than a caller-facing validation error. Unreachable by design; only the default is ever passed.
Tasks 7+9: complete (commits c9b6481..0fdada5, review clean, 2 minors deferred)

Reviewer judgment worth keeping: the two `Bun.sleep` concurrency tests are NOT CI flake risks. The peak-tracking increments run synchronously in all initial workers before any `await` resolves, so run-to-completion semantics fix the observed peak regardless of machine speed, and the ordering test asserts index-based order which is invariant under any completion order.

Task 8: dispatched (haiku), BASE 1242b4b.

Ruling (R12): Task 8's implementer returned NEEDS_CONTEXT on a genuine contradiction inside the brief. The dedupe key is `city|town|kind|name`, but the brief's dedup test built its comparison key as `city|town|name` and asserted no duplicates, which the implementation cannot satisfy. The implementer was right to stop rather than quietly reconcile them. Ruled: the implementation is correct and the test was wrong, so keep `kind` in the key and rewrite the test. Why: the test's fake fetcher returned the same hotels for both `CKIND=0` and `CKIND=2`, which cannot happen, because the government registry assigns one 業別 per lodging. Worse, the test never exercised deduplication at all: `crawlAll` issues each (city, town, kind) query exactly once and `parseDistricts` already dedupes towns, so the only real duplicate source is the same row appearing twice inside one response, which the test did not simulate. Dropping `kind` from the key would also merge two genuinely distinct registrations that happen to share a name in one town. Replaced it with two tests: one where a single response contains the same row twice, asserting the output collapses to one per (city, kind) and pinning the count at `CITIES.length * 2`; and one that states the intent explicitly, that a hotel and a bnb sharing a name in the same town are both kept. Task 8's expected count is now 11, not 10. Cost if wrong: if the official page ever lists one lodging under both 業別, the pipeline keeps two entries for it and the frontend shows a duplicate card, which the second test makes discoverable rather than mysterious.

Plan amended in commit b74640c, Task 8 brief re-extracted. Re-dispatching the same implementer with the correction.
Task 8: implementer DONE after the R12 correction (commit 35a48f5; 11 tests in file, full suite 85/85 across 9 files, typecheck clean, all tests use fake fetchers). Review dispatched (sonnet), BASE b74640c HEAD 35a48f5. Reviewer's primary charge: find a path by which silently incomplete data reaches the output without the job failing, specifically an empty or partial district lookup skipping a whole county, and confirm both replacement dedupe tests would fail if the behavior they pin were removed.

Ruling (R13): Task 8 review confirmed two silent-data-loss paths in my own plan text. Both get fixed in one round.

(a) Empty district list silently drops a whole county. `crawlAll` builds its query list straight from `parseDistricts` with no check, so a city whose lookup returns `[]` contributes zero queries and the crawl still succeeds. Every Taiwanese city has townships, so an empty list is always anomalous. Fix: throw a named error when any city's town list is empty, identifying the city. Chose throwing over logging because the plan's whole design is fail loud and preserve yesterday's data, and because the downstream health check compares against the previous run, so a first run missing a county would pass unnoticed.

(b) The truncation guard is blind to parse-level row loss. It compares `parseListing(html).length`, so 100 raw rows with 2 unparseable names reads as 98 and the guard stays silent on a genuinely truncated response. Fix: count row candidates from the HTML independently of parsing, guard truncation on that raw count, and additionally fail when the parsed count is below the raw count, because silently dropping rows is itself data loss worth failing on.

Cost if wrong: (a) a genuine future case of a city with no participating townships would need the check relaxed, though an empty *district* list is different from an empty *result* list, so this is unlikely; (b) a government page that legitimately emits an unnamed row would now fail the job instead of skipping that row, which is the direction I want but would need revisiting if it turns out to be routine.

Partial district lists (say 8 townships of 12) are NOT fixed here. Deferred deliberately: the only sound guard needs a per-city baseline to compare against, which the first run inherently lacks, so bolting it on now would add a Meta field and touch three unimplemented tasks for a much narrower failure mode than the empty case. Recorded as a follow-up below.

FOLLOW-UP (not in this plan): add per-city district counts to `meta.json` and a health-check gate that fails when a city's district count drops sharply against the previous successful run. This closes the partial-district-list hole that R13(a) leaves open.

Task 8: minor (deferred): with concurrency 3 and a per-request 300ms delay inside the fetcher, the effective pattern is bursts of up to 3 requests every ~300ms rather than one evenly spaced request. Defensible reading of the plan's politeness rule, but worth confirming against real server behavior before the first full crawl.
Task 8: minor (deferred): when one query throws, `Promise.all` rejects immediately but sibling worker lanes are not cancelled and keep issuing real requests until their own queue drains, wasting load on the government site after the failure is already known.
Task 8: minor (deferred): `USER_AGENT` says 問題請開 GitHub issue but carries no repository URL, so the stated contact route is not actionable. Cannot be fixed yet because this repo has no remote. MUST be filled in before the first real crawl runs against the government site.
Task 8: minor (deferred): the fan-out test asserts only `listingCalls.length > 22` rather than an exact count derivable from the fixture, a weaker pin than the boundary tests in the same file.
Task 8: fix round 1/5 dispatched (resume original implementer), FIX_BASE 35a48f5.
Task 8: fix round 1/5 (2 addressed, 0 open; commits 35a48f5..4f47484). Re-reviewer verified the empty-district check sits strictly before the query list is built and before the second mapWithConcurrency, so no listing request can fire for a dropped county; confirmed countRowCandidates and parseListing both return 75 on the real fixture so DroppedRowError cannot misfire on today's data; confirmed truncation is checked before dropped rows, so a 100-raw/98-parsed response reports truncation with count 100; and confirmed all five new tests fail against the pre-fix code.
Task 8: complete (commits 1242b4b..4f47484, review clean, 4 minors deferred)

Ruling (R14): remaining task order and batching. Task 10 alone, then Tasks 11+12 as one batch, then Task 13 alone, then Task 14 alone. Why: Task 10 owns the three-layer join fallback that decides whether a hotel gets coordinates at all, so it keeps its own reviewer. Tasks 11 and 12 are independent pure functions with complete code and no shared file, so they batch. Task 13 performs the only real network crawl in the plan, roughly 740 requests against a government site, so it gets a dedicated dispatch and review. Task 14 touches CI permissions and the commit-back behavior, which is the one place a mistake escapes this repo. Cost if wrong: a finding in Tasks 11 or 12 makes the fix round cover two modules.
Task 10: dispatched (haiku), BASE 4f47484.
Task 10: implementer DONE (commit 7eb3cce; 22 tests in file, full suite 112/112 across 10 files, typecheck clean). Review dispatched (sonnet), BASE 4f47484 HEAD 7eb3cce; reviewer charged with attacking the join for inputs that attach the wrong record or drop a matchable one.

Controller measurement against the real 15,671-record open data, run while the review was in flight (the reviewer does not have this file):
  - Layer 1 key (normalizedName, city, town): 0 collisions. Every key is unique across the whole registry.
  - Layer 2 key (normalizedName, city): 0 collisions. So layer 2 cannot attach a same-named hotel from a different township, which was the main theoretical worry about loosening the key.
  - Layer 3 phone: 1,049 numbers are shared by 2,473 distinct lodgings (15.8% of the registry), and 21 of those numbers span more than one county.
Conclusion: layers 1 and 2 are empirically safe; the phone layer is the real hazard. When the join falls through to it, a shared switchboard or family number can attach another lodging's coordinates and prices, and 21 numbers would do so across county lines. A wrong pin looks correct, so it is worse than a missing pin.

Ruling (R15): Task 10 review raised four Important plan-mandated findings. Combining them with my own measurement against the real registry, two get fixed, one is dismissed on evidence, and one needs no change.

(1) Layer 2 `(name, city)` ignoring town: NO CHANGE. The reviewer reasoned it could attach a same-named lodging from another township of the same county, which is sound in the abstract, but I measured 0 collisions on that exact key across all 15,671 records. The hazard is not reachable on this data. Recorded rather than acted on.

(2) Phone layer has no location component: FIX. My measurement makes this concrete rather than theoretical: 1,049 phone numbers are shared by 2,473 lodgings, 15.8% of the registry, and 21 of those numbers span more than one county. Fix by excluding ambiguous numbers from the phone index entirely, so a shared number yields no match instead of an arbitrary one. Chose exclusion over adding a city component because of the failure direction: an excluded number leaves the hotel unmatched and therefore absent from the map, which a user can see, whereas a same-county wrong match attaches another lodging's coordinates and prices to a page that looks entirely correct. A missing pin is recoverable, a wrong pin sends someone to the wrong place.

(3) `buildIndexes` first-wins is an arbitrary tie-break: RESOLVED BY (2), no separate fix. Layers 1 and 2 have 0 measured collisions so first-wins never fires for them, and excluding ambiguous phones removes the only index where it did.

(4) `unmatchedId` can collide for two distinct unmatched lodgings sharing name, city, town and kind: FIX, but not the way the reviewer suggested. Rather than widening the hash input, which would make a hotel's frontend URL change whenever the official page edits its address, add a duplicate-id guard to `joinHotels` that throws when two results share an id. That keeps ids maximally stable, fails loud in the plan's established style, and additionally covers a case neither the reviewer nor I had considered: two scraped rows matching the SAME open-data record would both carry that record's `hotelId` and collide identically.

Dismissed on evidence: the reviewer's Minor claim that a `tel` of `['-']` survives into `HotelDetail` and suppresses a real open-data number. `scripts/scrape/parse.ts:73` filters both `''` and `'-'` out via `isMissingPhone` before `ScrapedRow.tel` is built, so `scraped.tel` can never contain a dash. The reviewer flagged this from the brief's `normalizePhone` example without reading `parse.ts`, which was outside its diff.

Folded in as a cheap strict improvement while the file is open: add the en dash U+2013 to `normalizeName`'s strip set. The reviewer noted its absence is a drop risk, and with the phone layer tightened a drop now means no map pin at all.

Task 10: minor (deferred): `tel`, `facilities`, `images` and `reservationUrls` in the returned `HotelDetail` alias the source arrays rather than copies, weakening the 回傳新物件 guarantee if a downstream caller mutates them.
Task 10: minor (deferred): the explicit `　` in `normalizeName`'s character class is redundant because `\s` already matches U+3000.
Task 10: minor (deferred): no test contrasts a scraped phone against a different non-empty open-data phone, only against an empty one.
Task 10: fix round 1/5 dispatched (resume original implementer), FIX_BASE 7eb3cce.
Task 10: fix round 1 implementer DONE (commit 00c3ebb; 27 tests in file, full suite 117/117, typecheck clean). Scoped re-review dispatched (sonnet), FIX_BASE 7eb3cce HEAD 00c3ebb, charged mainly with over-correction risk since two of the three fixes make the join stricter or add a hard failure.

Controller measurement on the over-correction question the re-review is asked to judge (whether the phone exclusion counts distinct hotels or raw occurrences): 1,230 open-data records list more than one phone, but ZERO records repeat the same number across their own fields. So on today's data both counting methods exclude exactly the same 1,049 numbers and the difference is 0. Counting distinct hotels is still the strictly correct choice, because a future record listing one number in both its landline and mobile fields would have its own number excluded under occurrence counting. If the implementation counts occurrences, that is a latent-only defect worth deferring rather than another fix round.
Task 10: fix round 1/5 (3 addressed, 1 new Important; commits 7eb3cce..00c3ebb). Re-reviewer confirmed all three ordered fixes landed, the phone layer still matches unique numbers, and the duplicate-id guard correctly covers the whole result set including matched-versus-unmatched collisions. It then found the fix's own counting keys on tel-array occurrences rather than distinct hotel identity, and reproduced it with a synthetic record listing one number in two formats.

Ruling (R16): run fix round 2 rather than deferring, even though my measurement shows the defect is latent only (zero of 15,671 records repeat a number within their own tel array, so today both counting methods exclude exactly the same 1,049 numbers). Why: the finding I issued said "claimed by more than one distinct open-data hotel", and the implementation counted occurrences instead, so this is a deviation from an explicit order rather than a judgment call that happened to differ. The correction is a Set of hotel ids in place of a counter, which is small enough that letting a deviation stand would cost more in precedent than the round costs in time. Cost if wrong: one extra fix and re-review cycle on a defect that cannot fire on today's data.

Accepted operational risk, flagged for the final review: the duplicate-id guard halts the entire daily job when it fires, and the re-reviewer confirmed it can fire on legitimate data, namely two distinct unmatched lodgings sharing a normalized trade name, city, town and kind (two 海景民宿 in one town). There is no in-band resolution path; a human would have to intervene. I am keeping the loud failure because the alternative, appending a counter to disambiguate, makes a hotel's URL depend on iteration order and could swap two hotels' pages between runs. The risk is small on measured data: open data has 0 collisions on (name, city, town) across all 15,671 records, and the three districts I sampled had 0 unmatched hotels out of 202.
Task 10: fix round 2/5 dispatched (resume original implementer), FIX_BASE 00c3ebb.
Task 10: fix round 2/5 (1 addressed, 0 open; commits 00c3ebb..6e5ac12). Re-reviewer confirmed the counting now keys on hotelId in a Set, the exclusion condition was not inverted (size === 1 admits only single-claimant numbers), and the new test's two phone formats genuinely normalize to the same digits so the test proves what it claims.
Task 10: complete (commits 4f47484..6e5ac12, review clean, 3 minors deferred, 2 fix rounds)
Tasks 11+12: dispatched (haiku), BASE 6e5ac12. Briefs re-extracted first because the plan changed several times since they were first written.
Tasks 11+12: complete (commits 6e5ac12..75227d4, review clean, 1 minor deferred). Review confirmed all four gates use `>` so a ratio equal to the threshold passes, both denominators are correct (unmatched over total, missing coordinates over the matched subset), and division by zero is structurally impossible because each gate is either behind the empty-parse early return or wrapped in its own `> 0` guard.
Tasks 11+12: minor (deferred): the implementer's report misstated every file's line count (claimed 652 lines total against an actual 443) and carried a stray parenthetical about test counts. Code is correct and verbatim; only the self-reported metrics were wrong.
Controller resolved the review's ⚠️ item independently rather than trusting the report: `bun run typecheck` exits 0 with no output, and `bun test` reports 144 pass, 0 fail, 209 expect() calls across 12 files.

Ruling (R17): fold the USER_AGENT correction into Task 13's dispatch rather than leaving it deferred. Why: Task 13 is the first and only step in this plan that issues real requests to the government site, roughly 740 of them, and the current header claims a contact route (問題請開 GitHub issue) that carries no URL and is therefore not actionable by a site operator who wants to reach us. Sending a large volume of requests to a public service behind a false contact claim is worse than sending them with an honest statement of purpose and no contact link. The repository has no remote yet so a real URL cannot be supplied; the header will state purpose, frequency and non-official status truthfully, and the ledger keeps the follow-up to add the URL once a remote exists. Cost if wrong: one header string is revised twice instead of once.
Task 13: dispatched (sonnet), BASE 75227d4. Includes the USER_AGENT correction as a precondition, then the pipeline implementation, then the first real crawl.

=== Task 13 first real crawl: the 100-row guard fired on live data ===

Run failed with `TruncatedResultError: 查詢 臺南市 中西區 (bnb) 回傳 100 筆`. The guard worked exactly as designed and caught a false assumption in my own plan: (縣市 × 行政區 × 業別) is NOT a fine enough grain. The plan had written name-prefix subdivision as "不在 v1 範圍，v1 只要能明確報錯即可", which is now untenable because without it the pipeline can never produce data at all.

Separately, the implementer found and fixed a real bug that 144 tests could not catch: `USER_AGENT` contained Chinese characters, and HTTP header values must be ASCII, so `fetch` threw a TypeError on every request. The reason no test caught it is that every test injects a fake fetcher, making `createHttpFetcher` the one function in the codebase with zero coverage. The header is now English and every claim in it is true.

Investigation before ruling, all measured rather than assumed:
  - Hidden pagination: probed 12 candidate parameters (page, pageNo, p, start, offset, rows, pageSize, limit, maxrows, PAGE, ROWNUM, top). Every one still returned exactly 100. The cap is hard.
  - `SubsidyBusiness.jsp`, an endpoint I had grepped earlier but never opened: it is a 業者專區 landing page with zero hotel rows, not a second view of the list.
  - `CK1` is a 優惠旅宿業者 toggle. It yields the with-promotion subset only (23 of the capped 臺南市中西區 set) and cannot express the complement, so it is not a partition axis.
  - `TRA003002` is a SUBSTRING match, not a prefix match: querying 民宿 in 臺南市中西區 returns 21 rows although none of the visible 100 names begins with 民宿. So single-term queries produce overlapping buckets and coverage has to be proven rather than assumed.
  - Scope of the problem: scanned all 432 (town, kind) combinations across the 11 counties that were truncated at county grain. Exactly 6 combinations hit the cap, and all six are 民宿: 臺南市中西區, 屏東縣恆春鎮, 臺東縣臺東市, 花蓮縣吉安鄉, 花蓮縣花蓮市, 澎湖縣馬公市.
  - Subdivision cost: a greedy set cover over the registry's names for those six districts needs 821 to 882 terms in total, depending on how broad a term is allowed to be. Loosening the per-term registry-frequency limit from 90 to 350 only moves the total from 882 to 821, because the cost is dominated by the long tail of names sharing no substring with any other. So roughly 820 extra requests, taking the daily total from about 740 to about 1,560, which is around three to four minutes at concurrency 3 with a 300ms per-request delay.

Ruling (R18): implement name-based subdivision now as a new Task 15, rather than shipping with six truncated combinations or deferring it. Why: the entire premise of this project is that the official page caps at 100 rows and hides the rest, so leaving six combinations truncated would reproduce the exact defect we set out to fix, and would do it in Kenting, Hualien, Taitung and Penghu, which are the districts where this subsidy is most used. The 820 extra daily requests are a real cost but a bounded and defensible one for a once-daily read-only job against a public page. Cost if wrong: the daily crawl roughly doubles in length, and if the government ever tightens rate limits the subdivision phase is the first thing to throttle.

Design decisions inside R18, recorded because they are not obvious:
  - The cover is computed from the open-data registry's names for that (city, town). This works because participation is a subset of the registry, the same assumption the join already relies on and which measured 202 of 202. The pipeline already fetches open data BEFORE crawling, so the data is in hand.
  - Coverage is asserted, not assumed. The capped response still yields 100 real participating names; every one of them must be re-found by at least one cover term, otherwise the registry-derived cover has a hole and the job fails. This converts the subset assumption into a per-district assertion, and is the single most valuable part of the design.
  - Cover terms are chosen optimistically rather than conservatively, because the existing truncation guard is the backstop: if a sub-query still returns 100 or more, subdivision recurses with a narrower term. The recursion floor is an explicit failure rather than silent truncation.
Task 15: to be added to the plan, then Task 13 re-run.

Ruling (R19): Task 15's implementer returned BLOCKED on a genuine contradiction inside my own test fixtures, and it was right to stop. I verified its reasoning independently. Test 4 used names 海景民宿0 through 海景民宿199 and asserted no emitted term reaches 90 candidate hits. But 海景民宿1 has no usable substring of length 3 or less: 宿1 and 民宿1 each match 111 names, because 海景民宿1, 海景民宿10 through 19, and 海景民宿100 through 199 all contain them, while 海, 景, 民 and 宿 each match all 200. So that name necessarily falls to the whole-name fallback, and the fallback term 海景民宿1 itself matches 111 names, making the assertion unsatisfiable. Fixed by zero-padding the indices to three digits, which gives every name a three-character substring matching only itself, so the greedy pass never needs the fallback and both tests then exercise distinct behavior: test 4 covers the greedy selection respecting the limit, test 6 covers the fallback guaranteeing coverage when every substring is too broad.

Ruling (R20): the implementer's nested-concurrency concern is a real defect and is fixed. The outer crawl runs 3 workers, and my integration spec had each subdividing worker open its own pool at the same concurrency, so up to 9 requests could be in flight against the government site at once, breaking the stated politeness cap of 3. Subdivision is now specified to run sequentially, which leaves the outer cap of 3 as the true bound on in-flight requests. Cost if wrong: the subdivision phase is slower, roughly 88 seconds for 882 requests at three in flight, which is irrelevant for a daily job.

Ruling (R21): the fallback path may legitimately emit a term that is still too broad, for example when one lodging's name is a prefix of a hundred others in the same district. That sub-query then trips the truncation guard and fails the job rather than silently returning partial data. I am keeping that behavior and documenting it in the code rather than adding recursion, because my measurement showed none of the six capped districts needs the fallback at all. Cost if wrong: a district whose names have that shape fails the daily job until someone extends the term length.

Accepted (R22): the implementer's second concern is real but narrow and is deferred. The coverage assertion can only check names that parsed successfully, so a row that fails to parse inside an already-truncated response escapes it. The truncation check runs before the dropped-row check by design, so that response throws on truncation and the unparsed row's name is never known. A truncated response that also contains unparseable rows is a compound anomaly and the job fails either way; only the assertion's completeness is affected.

Accepted (R23): the implementer omitted required test item 4 as a true duplicate of the existing `should propagate a truncation error instead of silently accepting partial data` test, same arrange, act and assert. I checked and agree; the no-duplicate-tests rule applies and adding it would have been noise.

Plan amended in commit 97051af, Task 15 brief re-extracted. Resuming the implementer with all four rulings.
Task 15: implementer DONE after the R19..R23 rulings (commits c88efc6, 9b01b31; 11 subdivide tests, 20 crawl tests, full suite 160/160, typecheck clean). Review dispatched (sonnet), BASE 97051af HEAD 9b01b31.

Ruling (R24): the review's first Important finding, an undisclosed `USER_AGENT` rewrite bundled into commit 9b01b31, is NOT a defect and NOT scope creep by Task 15's implementer. I ordered that change myself in Task 13's dispatch as its Step 0. Task 13 made the edit in the working tree and then returned BLOCKED before committing, so Task 15 inherited a modified `scripts/scrape/crawl.ts` and committed it alongside its own work. The reviewer could not have known this because my Task 15 dispatch told it about the untracked `scripts/pipeline.ts` and said to leave it alone, but never mentioned the already-modified `crawl.ts`. That omission is mine. The change itself is correct and necessary: HTTP header values must be ASCII, so the previous Chinese header made `fetch` throw on every real request. Recorded so the final review does not re-raise it. Process lesson worth keeping: when a task returns BLOCKED with uncommitted working-tree changes, the next dispatch must name those changes explicitly.

Ruling (R25): the review's second Important finding, that no test asserts on request count so a future widening of `SUBDIVISION_CONCURRENCY` would pass the whole suite silently, is correct and gets fixed. The entire politeness argument rests on a single private constant, and right now that property is verifiable only by reading the constant rather than by running the suite. A test that tracks peak simultaneous fetcher calls converts it into an enforced invariant. Cost if wrong: one more test to maintain.

Ruling (R26): the review's third Important finding is the coverage-boundary gap already accepted as R22, re-raised because it is plan-mandated. The reviewer sharpened it usefully: a row that `ROW_PATTERN` does not even recognise as a row candidate lowers both the raw and the parsed count equally, so neither the truncation guard nor `DroppedRowError` sees it, and it never enters `truncation.names` either. That is inherent to regex parsing rather than specific to subdivision, and the same exposure has existed since Task 5. Keeping the ruling: accepted, deferred, and surfaced to the user in the final list rather than fixed here.

Folded into the same fix round because both are one-line changes in a file already being touched: deduplicate the names in `CoverageGapError.missing`, and include the offending `term` in `TruncatedResultError`'s rendered message so an operator can triage a subdivision failure from the log alone.
Task 15: fix round 1/5 dispatched (resume original implementer), FIX_BASE 9b01b31.
Task 15: fix round 1/5 (3 addressed, 0 open; commits 9b01b31..ebd2db8). Re-reviewer confirmed the new peak-tracking test genuinely creates overlap (the fake fetcher awaits between increment and decrement, and the scenario forces every combination to subdivide), and independently checked the implementer's mutation claim: 3 outer workers times 2 available terms equals the reported peak of 6, so the claim is arithmetically consistent rather than merely asserted. Also confirmed the no-term truncation message is byte-for-byte unchanged so existing message-matching tests are unaffected.
Task 15: complete (commits 97051af..ebd2db8, review clean, 2 minors folded in, 1 fix round)

Note: the Task 15 fix re-reviewer emitted a notify-marker shell command in its output text. Subagents must never write that marker, since it rings the main session falsely. It appears to have been printed rather than executed, and any stray content will be overwritten when I next hand control back. Recorded because it is a subagent instruction violation worth noticing, not a code defect.

Task 13 (re-run): dispatched (sonnet), BASE ebd2db8. The pipeline must now supply crawlAll's nameUniverse from the open-data registry, which the pipeline already fetches before crawling.

=== Task 13 re-run: the pipeline completed against the live site ===

No error thrown. Results from data/meta.json:
  totalHotels 4105, matchedCount 4101, unmatchedCount 4 (99.9% match rate)
  21 counties in cityCounts, 雲林縣 correctly absent
  data/index.json 997,022 bytes raw, 128,279 bytes gzipped (design estimated ~120KB gzip)
  21 files in data/city/, elapsed roughly five minutes
  Largest counties: 花蓮縣 632, 屏東縣 430, 宜蘭縣 416, 臺東縣 391, 臺南市 348

The most important outcome is what did NOT happen: no `CoverageGapError`. Subdivision ran on all six previously capped combinations and every name from each truncated response was re-found by some cover term. That validates at national scale the assumption the entire join rests on, that every participating lodging appears in the open-data registry. Before this run I had only sampled three districts (202 of 202).

The number that justifies the project: my county-grain measurement, which is the finest grain a member of the public can actually query on the official page, summed to 2,326 lodgings. The real total is 4,105. So roughly 1,780 lodgings, about 43% of all participants, are invisible on the official site. This is the first time that figure has been measurable, and it is only measurable because subdivision exists.

Also worth recording: the four capped counties with the largest totals (花蓮縣 632, 屏東縣 430, 臺東縣 391, 臺南市 348) are exactly the ones that were truncated, so the hidden data was concentrated in the districts where this subsidy is most used. Shipping without Task 15 would have lost precisely the most valuable part of the dataset.

Task 13: implementer resumed with the run results to write its report and commit. It must not re-run the crawl.
Task 13: implementer DONE (commit 4107c58; typecheck clean, 163 tests, elapsed 5m17s). Review dispatched (sonnet) with a code-only diff, `data/` deliberately excluded because the commit adds about 7MB of generated JSON across 22 files and reading machine output would consume a reviewer's context for nothing. I verified the data myself instead.

Controller diagnosis of the 4 unmatched lodgings, which the implementer left undiagnosed: all four are genuinely ABSENT from the open-data registry. 台北板橋馥華艾美酒店 in 新北市板橋區, plus 海洋渡假村, 勝國大飯店 and 澎湖海悅飯店 in 澎湖縣馬公市. I searched the registry by normalized name and by name fragment; 澎湖 has 豐國大飯店 but no 勝國大飯店, and there is no 澎湖海悅飯店 or 海洋渡假村 at all. So `matched: false` is correct behavior, and the real finding is that the registry is 99.90% complete rather than complete.

Two defects I found from the real data, to be folded into one fix round once the review returns:

(1) Address prefix duplication for unmatched lodgings. `toDetail`'s fallback is `${city}${town}${addressFromOfficial}`, but the official page supplies a full address for these entries, so the result doubles the prefix: 澎湖縣馬公市澎湖縣馬公市啟明里臨海路3號. The 板橋 entry is TRIPLED, because the official page's own value already contains the prefix twice. Fix: only prepend when the official address does not already start with the city.

(2) The subdivision coverage assertion is too strict to survive real registry gaps. It requires every name from a truncated response to be re-found, and now I have hard evidence that 4 participating lodgings (0.10%) are genuinely missing from the registry. None of them happened to sit in a subdivided combination today, which I confirmed by checking all six, so the assertion passed. Had one been there, `CoverageGapError` would have failed the entire daily job permanently until a human intervened. The assertion exists to detect a systemic cover hole, which would leave dozens of the 100 names unfound, not to detect one or two registry gaps. Fix: allow a small bounded number of missing names, log them prominently, and fail only above the threshold. With a measured gap rate of 0.10%, the expected number of gaps among 100 names is about 0.1, so a threshold of 5 tolerates real noise while still catching any systemic failure by a wide margin.

Ruling (R27): Task 13 review found one Important issue I had missed, and it is real: stale `data/city/{city}.json` files are never pruned. The write loop only writes cities present in the current run, and nothing lists or clears the directory, so a county whose participation drops to zero keeps serving the previous run's file indefinitely. This matters more than it first looks, because the programme itself ends on 11/30 and 12/31, at which point participation drops toward zero everywhere and the site would serve stale files forever. Fix: prune city files not present in the current run.

Ruling (R28): all three outstanding fixes go to Task 13's implementer in one dispatch, even though two of them live in files owned by earlier tasks (`scripts/join/match.ts` from Task 10 and `scripts/scrape/crawl.ts` from Task 15). Why: all three were surfaced by the same real run, they touch three different files with no overlap, and the skill's guidance is to batch small same-shape work rather than spawn a fixer per finding, each of which would rebuild context and re-run the suite. Task 13's implementer also has the freshest context on the run that exposed them. Cost if wrong: a fix round's diff spans three files instead of one, so the re-review has to check three areas.

Ruling (R29): the review's Minor finding, that a process killed mid-write leaves `data/city/` mixed-vintage with no `meta.json` to signal it, is accepted and not fixed. The reviewer's own analysis is the reason: `meta.json` is written last, so a killed run leaves the previous good meta in place as the next run's health-check baseline, and the next successful run overwrites every file. Making this fully atomic would mean writing to a staging directory and swapping, which is more machinery and its own partial-state failure modes, for a window of a few minutes once a day. Cost if wrong: a killed run leaves mixed-vintage city files until the next successful run, at most 24 hours.
Task 13: fix round 1/5 dispatched (resume implementer), FIX_BASE 4107c58, three findings across three files.
Task 13: fix round 1/5 (3 addressed, 0 open; commits 4107c58..b660e28). Re-reviewer confirmed the pruning cannot delete a file it should keep (both sides of the comparison derive from the same city string with no normalisation step between write and prune), is scoped to `data/city/` and `.json` files only, no-ops on ENOENT for the first run, runs after the writes, and logs each deletion. Coverage tolerance boundary confirmed at exactly 5 passing and 6 throwing. Address fallback confirmed byte-identical to the old behavior when the prefix is absent. Both widened fixtures still test what their titles claim.

Controller measurement that settled the implementer's town-only-prefix concern: across all 4,105 scraped addresses, 4,105 start with the city and zero start with the town alone, so that gap is unreachable on real data. Deferred. Related correction worth recording: spec §1 item 3 claims the official page gives a truncated address such as 新城村中正路23巷23號. That is true of the unfiltered default page, but every address returned at the (city, town) query grain the pipeline actually uses carries the full prefix. The spec's problem statement is wrong on that point, though nothing functional depends on it since a matched lodging uses the open-data address.

Ruling (R30): the re-review surfaced a regression that my own ordered fix introduced, and it must be fixed. Pruning per county combined with a health check that only gates aggregate ratios means a county that transiently returns an empty result set, without tripping `EmptyDistrictListError` or `DroppedRowError` since those guard district-list structure and row-count integrity rather than a legitimately empty result, would keep the total shrink under the 20% threshold when that county is a small share of 4,105. The health check passes and pruning then deletes that county's last known good file permanently. Before my fix a stale but correct file merely lingered; after it, the file is gone. I turned old data into no data. Fix: add a per-county gate to `checkHealth`, failing when a county that had a non-zero count in the previous run is absent or zero now. The baseline already exists in `previousMeta.cityCounts`, so no new plumbing is needed, and there is no threshold to tune. A county legitimately emptying out is exactly the event a human should confirm. Cost if wrong: when the programme ends and counties genuinely empty, the job fails until the operator disables the cron, which is the correct moment for a human to be involved anyway.

Ruling (R31): the coverage tolerance I ordered in R28 traded a hard failure for a `console.warn` with no persistence, no counter and no escalation. The re-reviewer is right that this means a slow decline in registry completeness could go unnoticed indefinitely while up to five lodgings per capped district silently vanish from the map each day. I replaced loud failure with quiet bleeding. Fix: give `crawlAll` an optional `onCoverageGap` sink, have the pipeline collect what it reports, and record it in `meta.json`. Because `data/` is committed on every run, a growing list in `meta.json` shows up in the daily git diff, which gives real observability for zero infrastructure. Chose the callback over changing `crawlAll`'s return type because the latter would ripple through every caller and test. Cost if wrong: `Meta` gains one optional field and `crawlAll` one optional option.
Task 13: fix round 2/5 dispatched (resume implementer), FIX_BASE b660e28.
Task 13: fix round 2/5 (2 addressed, 0 open; commits b660e28..6ddc0d8). Re-reviewer verified the per-county gate fires for both an absent county and an explicit zero, cannot over-fire on a partial drop because it compares zero against non-zero rather than a ratio, is skipped when previousMeta is null so the first run can still write, and names every emptied county rather than only the first. It traced the pipeline ordering and confirmed the hole is closed: checkHealth at line 115, process.exit(1) at 120, writes from 124, pruning at 131, so a failed gate writes nothing and deletes nothing. It also verified the zero-modified-tests claim by grepping every buildMeta call site rather than accepting it.
Task 13: minor (deferred): on a true full wind-down where scraping returns zero hotels everywhere, checkHealth's pre-existing zero-parse early return fires first and reports 解析出 0 筆旅宿，官網結構可能已變更, which misdirects the operator toward a site-structure change rather than the programme ending. Pre-existing and out of this fix's scope. By the time it matters the operator is disabling the cron anyway.
Task 13: minor (deferred): the per-county gate compares only against the immediately previous run, so consecutive legitimate zero-outs during the programme wind-down need manual judgment each day.
Task 13: minor (deferred): toleratedCoverageGaps is written to meta.json but nothing reads or trends it; review is a manual git-diff exercise, which was the design intent.
Task 13: complete (commits ebd2db8..6ddc0d8, review clean, 3 minors deferred, 2 fix rounds)

Ruling (R32): Task 14's two live verification steps cannot be performed as the plan writes them, and I am adapting rather than skipping the task. Step 2 asks for a manual `workflow_dispatch` run, which requires the repository to exist on GitHub; this repo has no remote, so that step is impossible today and becomes a documented handover item rather than a completed check. Step 3 asks to prove the health check blocks by temporarily setting a threshold to zero and running the pipeline, which would cost another roughly 1,560 requests against the government site on top of the three runs already made today. The health gates now carry 17 unit tests covering every threshold on and over the line, including the four new per-county tests, so a live re-run would add nothing that the suite does not already prove. I am replacing Step 3 with a static verification of the workflow file plus a statement of what the suite already establishes. Cost if wrong: the workflow's real behavior is unverified until the user pushes to GitHub and triggers it once, which is exactly what the handover note will tell them to do.
Task 14: minor (deferred): no explicit success log line after the commit and push, so an operator sees only git's own output rather than a message symmetric with the no-op branch's echo.
Task 14: complete (commits 6ddc0d8..8c8e70e, review clean, 1 minor deferred)

Review confirmed two independent layers protect committed data: pipeline.ts exits before any write when the health gates fail, and the workflow's default `if: success()` chain means the commit step is never reached after any failed step. It also verified the no-op branch is correct for a subtler reason than surface reading: runners execute multi-line `run:` blocks under errexit, and a bare `git diff --staged --quiet` returning 1 would normally abort the step, but a command used as an `if` condition is exempt from `set -e`, so both paths behave correctly.

Handover items recorded by Task 14, both requiring the user:
  1. Push to GitHub and trigger `daily-pipeline` once manually. There is no remote, so the workflow has never actually executed.
  2. Fill the repository URL into `USER_AGENT` in `scripts/scrape/crawl.ts` before the schedule goes live, so a government site operator reading their logs can reach the project. The header is honest today but carries no contact route.
  3. Confirm the workflow's intended home is the default branch. Scheduled runs only ever fire on the default branch, so the bare `git push` is safe there, but a manual `workflow_dispatch` from a feature branch would commit to that branch.

ALL 16 TASKS COMPLETE. Dispatching the final whole-branch review.

=== FINAL WHOLE-BRANCH REVIEW (opus) — verdict: With fixes ===

The review corrected my own bookkeeping: the ledger holds 32 rulings and 25 deferred minors, not the 30 and 17 I reported when dispatching it. My grep undercounted.

Ruling (R33): the final review OVERTURNED R15(1) and it is right. I had argued that layer 2 of the join, name plus city ignoring town, is safe because I measured zero collisions on that key across all 15,671 registry records. The reviewer showed the reasoning conflates unambiguity with correctness: zero collisions proves each key maps to exactly one record, it says nothing about whether that record is the right one. The hazard was never ambiguity, it is a false positive, where a scraped row with no registry record in its own township falls through to layer 2 and attaches the one same-named record from a different township of the same county. Zero collisions merely guarantees the wrong attachment is unique and stable. It then found five real cases in the committed data, 0.12%, all 新莊區 lodgings carrying 新店區 addresses, and I confirmed all five have matched true. A user filtering 新莊區 sees a lodging whose address and map pin are both in 新店區. Accepting the correction: layer 2 stays, because two of the five have 新莊 in their own name and look like registry Town errors that layer 2 correctly rescued, but the layer must become auditable rather than invisible.

Controller checks the review asked for and I could perform:
  - `https://taiwantravel.tad.gov.tw/robots.txt` returns HTTP 404. No robots.txt exists, so there is no crawl directive to respect or violate.
  - 台 versus 臺 is not systemic: of 154 lodgings whose names contain 台, exactly 1 is unmatched. The two datasets agree on the character, so the one unmatched case is individual, and `normalizeName` does not need to fold the variant.
  - The five 新莊/新店 records are confirmed present and all matched true.

Merge blockers accepted from the review, going into one fix wave:
  I1 per-township health gate. A single township's bad-but-HTTP-200 response passes all three crawl guards and both existing health gates, then silently overwrites that county's file with less data. More likely than a whole county emptying, and it is the same mistake R30 identified one level down.
  I5 `USER_AGENT` has no contact route, and merging to the default branch is itself the act of enabling a never-executed daily schedule.

Also folded into the same wave, all cheap and high value: I3 match-layer counts in Meta, which is what makes R33 auditable; I6 an offline ASCII assertion on the header, the one-line test that would have caught the bug three live runs found; I4 the spec corrections, because the spec is the authority the frontend plan will argue from and it is currently wrong about request volume, subdivision scope and the totals; M1 not retrying 4xx except 429, so being blocked does not triple our load; and a `pipelineCommit` field in meta.json so committed data always names the code that produced it.

Deferred from this wave, recorded rather than dropped: the raw-scrape cache (review recommendation 3) is the highest-value structural change but is real work and belongs in its own task; M2 through M9 stay minor.
