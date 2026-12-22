# Goldfish Annotated Review Report

**Status:** resolved
**Target:** `docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md` (`full file: lines 1–308 -> 358 lines`)
**Source Findings:** `consolidated_review_report.md` (`A1–A15` synthesizing Stages 5–9)
**Resolution Summary:** Accepted fixes: 15 | Contested: 0 | Escalated: 0 | Declined: 0 | Remaining unaddressed: 0

## Prioritized Findings & AI Suggestions

### [Issue A1] [`egm-zoom-out`, `egm-inventive-catalyst`, `egm-comprehension`, `egm-design`, `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`] - Severity: Blocker
*   **Affected Scope:** [Lines 23, 71–88, 151, 201–205](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L71-L88) (`Track 1: Consolidated PR Staging CI/CD Flow`, `Detailed Implementation Plan #1`)
*   **Discrepancy Description:** `test` runs `front generate` configured with `ENVIRONMENT: staging` `"plus staging secrets"` without `environment: staging` (which evaluates secrets to empty strings in `test` or breaks fork-PR isolation), omits `NODE_ENV: production` required by `front/nuxt.config.ts#L88`, leaves an unresolved `"or"` between uploading artifacts vs rebuilding, and uploads `back/lib` redundantly despite `firebase.json#L12-L13` `functions.predeploy` running `npm --prefix "$RESOURCE_DIR" run build`.
*   **Rationale:** Keeping `test` secret-free and running staging `front generate` inside the `environment: staging` job resolves fork-PR safety, missing secret scoping, and `NODE_ENV` correctness without artifact plumbing.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `.github/workflows/firebase-hosting-staging.yml` lines 47–59 and `front/nuxt.config.ts` line 88 (`process.env.NUXT_PUBLIC_USE_EMULATORS === 'true' || process.env.NODE_ENV !== 'production'`). Removing staging `front generate` and `back-lib`/`front-public` artifact transfers from `test` and moving staging `front generate` (`NODE_ENV: production`, `ENVIRONMENT: staging`, `NUXT_PUBLIC_USE_EMULATORS: 'false'`, and all 10 `staging` secrets) into the staging job makes fork PRs pass `test` cleanly and fixes staging builds.
*   ***Proposed Edit:***
    *   Location: Track 1 (`lines 71–88`) & Detailed Implementation Plan §1 (`lines 201–205`)
    *   Change: Specify in `test` (`needs: install`) only secret-free checks (`back` lint/typecheck/build/jest, `front` `nuxi prepare`/lint/typecheck/vitest and emulator/check build without staging secrets, `e2e` typecheck) with zero artifact uploads; run the staging `front generate` (`NODE_ENV: production`, `ENVIRONMENT: staging`, `NUXT_PUBLIC_USE_EMULATORS: 'false'`, and the 10 named `staging` secrets: `FUNCTIONS_URL`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_MEASUREMENT_ID`, `FIREBASE_VAPID_KEY`, `FIREBASE_APP_CHECK_SITE_KEY`) inside the `deploy` (`environment: staging`) job.

### [Issue A2] [`egm-zoom-out`, `egm-inventive-catalyst`, `egm-comprehension`, `egm-design`, `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`] - Severity: Blocker
*   **Affected Scope:** [Lines 45, 84–86, 204–205](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L201-L205) (`CUJ 1`, `Track 1`, `Detailed Implementation Plan #1`)
*   **Discrepancy Description:** Job-level `concurrency: { group: firebase-staging-deploy, cancel-in-progress: false }` applied separately on `deploy` and `e2e-test` leaves a window where a second push's `deploy` could run between Push 1's `deploy` and Push 1's `e2e-test`. Detailed Plan #1 also packs 4 jobs into one dense paragraph and omits fresh-runner checkout, Node 24, `node_modules` / `~/.cache/Cypress` caching, `GCLOUD_PROJECT` / `GOOGLE_APPLICATION_CREDENTIALS`, `back/.env` cleanup (`GEMINI_API_KEY`), and the 4 Chrome Cypress staging env vars.
*   **Rationale:** Keeping `deploy` and `e2e-test` as **two separate jobs** preserves GitHub Actions "Re-run failed jobs" so a transient Cypress failure only re-runs `e2e-test` without rebuilding or redeploying, while moving `concurrency` to the **workflow level** (for same-repo PRs and `workflow_dispatch`) serializes the whole `install -> test -> deploy -> e2e-test` sequence cleanly across pushes.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Updated per developer feedback to avoid rebuilding/redeploying on failed E2E re-runs. Using workflow-level concurrency (`group: ${{ (github.event_name == 'workflow_dispatch' || github.event.pull_request.head.repo.full_name == github.repository) && 'firebase-staging-pipeline' || format('fork-{0}', github.ref) }}`, `cancel-in-progress: false`) isolates fork PRs to their own ref while preventing any two staging runs from interleaving between `deploy` and `e2e-test`, and keeping `deploy` (`needs: test`) + `e2e-test` (`needs: deploy`) as separate jobs with full runner steps (`if: always()` cleanup of `$RUNNER_TEMP/staging-sa.json` and `back/.env`) resolves every missing-wiring gap.
*   ***Proposed Edit:***
    *   Location: Architecture diagram & Track 1 (`lines 71–88`), CUJ 1 (`line 45`), Detailed Implementation Plan §1 (`lines 201–205`)
    *   Change: Keep `deploy` (`needs: test`) and `e2e-test` (`needs: deploy`) as separate jobs, move non-canceling `concurrency` to workflow level (`group: ${{ (github.event_name == 'workflow_dispatch' || github.event.pull_request.head.repo.full_name == github.repository) && 'firebase-staging-pipeline' || format('fork-{0}', github.ref) }}`, `cancel-in-progress: false`), and split Item 1 into per-job bullets documenting exact runner steps: `deploy` (`actions/checkout@v6`, `actions/setup-node@v6` Node 24, `actions/cache@v5` for `node_modules`, staging `front generate`, `$RUNNER_TEMP/staging-sa.json` write, `cd back && yarn migrate:prod` with `GCLOUD_PROJECT: my-pills-staging-460b5` and `GOOGLE_APPLICATION_CREDENTIALS: ${{ runner.temp }}/staging-sa.json`, `back/.env` `GEMINI_API_KEY` write, `w9jds/firebase-action@v15.10.1` deploy, `if: always()` `rm -f "$RUNNER_TEMP/staging-sa.json" back/.env`) and `e2e-test` (`actions/checkout@v6`, `actions/setup-node@v6`, `actions/cache@v5` for `node_modules` + `~/.cache/Cypress`, `cypress-io/github-action@v7` with `working-directory: e2e`, `browser: chrome`, `install-command: yarn --cwd e2e cypress install`, `CYPRESS_BASE_URL`, `CYPRESS_FIREBASE_SERVICE_ACCOUNT`, `SERVICE_ACCOUNT`, `CYPRESS_FIREBASE_APPCHECK_DEBUG_TOKEN`, and `actions/upload-artifact@v7` on `failure()`).

### [Issue A3] [`egm-inventive-catalyst`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-codebase-details`] - Severity: Blocker
*   **Affected Scope:** [Lines 85, 88, 204, 210](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L204) (`Track 1`, `Detailed Implementation Plan #1–2`)
*   **Discrepancy Description:** Gating the staging job with `if: github.event.pull_request.head.repo.full_name == github.repository` evaluates `false` when `workflow_dispatch` triggers the workflow because `github.event.pull_request` is `null`.
*   **Rationale:** Manual triggers added alongside `pull_request` silently skip deployment and E2E unless `workflow_dispatch` is allowed in the expression.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Exact GitHub Actions event semantics. Updating the condition unblocks manual branch staging triggers while keeping fork PRs blocked from `staging` secrets.
*   ***Proposed Edit:***
    *   Location: Track 1 (`line 85`) & Detailed Implementation Plan §1 (`line 204`)
    *   Change: Update the `if:` condition to `if: github.event_name == 'workflow_dispatch' || github.event.pull_request.head.repo.full_name == github.repository`.

### [Issue A4] [`egm-design`, `egm-zoom-out`] - Severity: Blocker
*   **Affected Scope:** [Lines 139, 275–281](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L275-L281) (`Track 4`, `Detailed Implementation Plan #12`, `back/tsconfig.build.json`)
*   **Discrepancy Description:** `back/tsconfig.build.json` compiles `include: ["src"]`, and placing the seed script inside `back/src/scripts/seed-emulator.ts` risks packaging emulator-only code into `back/lib/` Cloud Functions unless excluded cleanly. Placing the script outside `src/` (matching `back/migrations/`) avoids build-boundary leakage altogether.
*   **Rationale:** Verified `back/tsconfig.build.json` (`include: ["src"]`) and `back/migrations/` layout. Moving the file to `back/scripts/seed-emulator.ts` mirrors `back/migrations/` and removes any risk of bundling seed scripts into Cloud Functions deploys.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Moving the script outside `back/src/` to `back/scripts/seed-emulator.ts` is simpler and eliminates the `back/tsconfig.build.json` edit entirely.
*   ***Proposed Edit:***
    *   Location: Track 4 (`line 139`) & Detailed Implementation Plan §12 (`lines 275–282`)
    *   Change: Move path from `back/src/scripts/seed-emulator.ts` to `back/scripts/seed-emulator.ts` (outside `back/src/`, matching `back/migrations/` so `back/tsconfig.build.json` never compiles it into `back/lib/`), and drop `back/tsconfig.build.json` from item 12's modified files.

### [Issue A5] [`egm-zoom-out`, `egm-inventive-catalyst`, `egm-comprehension`, `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`] - Severity: Blocker
*   **Affected Scope:** [Lines 140, 279, 281, 302](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L279-L281) (`Track 4`, `Detailed Implementation Plan #12`, `Verification Plan`, `back/package.json`)
*   **Discrepancy Description:** Item 12 leaves an unresolved `"or"` branch in `back/package.json` `"seed"` and includes `${FIREBASE_AUTH_EMULATOR_HOST:-127.0.0.1:9099}` / `${FIRESTORE_EMULATOR_HOST:-127.0.0.1:8080}` fallbacks that neutralize the unset-env abort check verified at line 302. Hardcoding `GCLOUD_PROJECT=my-pills-staging-460b5` also goes unexplained relative to Non-Goal 4.
*   **Rationale:** Standalone `yarn --cwd back seed` must fail closed when emulator variables are absent, and inherit host variables injected by `firebase emulators:exec` during `yarn dev`.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified `.firebaserc` sets `"default": "my-pills-staging-460b5"` and `firebase.json#L59` enables `"singleProjectMode": true`. Removing `:-` fallbacks and fixing `"seed"` to `"ts-node scripts/seed-emulator.ts"` preserves fail-closed standalone behavior while resolving the `"or"` choice and clarifying `.firebaserc` project namespace alignment.
*   ***Proposed Edit:***
    *   Location: Track 4 (`line 140`), Detailed Implementation Plan §12 (`lines 279–282`), Verification Plan (`line 302`)
    *   Change: Specify `"seed": "ts-node scripts/seed-emulator.ts"` (no `:-` fallbacks, no `"or"` branch); require `seed-emulator.ts` to validate that `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` are set and point to `127.0.0.1` or `localhost`, defaulting `projectId` to `process.env.GCLOUD_PROJECT || 'my-pills-staging-460b5'` (matching `.firebaserc` `default` / `singleProjectMode: true` local emulator namespace); split Verification Plan line 302 into standalone abort test vs emulator startup test.

### [Issue A6] [`egm-design`, `egm-structural`, `egm-zoom-out`] - Severity: Major
*   **Affected Scope:** `FeatureRange` (`lines 1–196`, adjacent to `## Non-Functional Requirements`, [lines 149–153](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L149-L153))
*   **Discrepancy Description:** `feature-spec-standard.md` mandates a `## Risks & Limits` / `## Risks & Mitigations` section detailing failure modes, security boundaries, and scalability limits, which is absent in `lines 1–196`.
*   **Rationale:** Tracks 1–4 introduce cross-cutting operational risks (shared staging DB contention across concurrent PR branches, forward-only `migrate:prod` schema shifts, live Giygas `3 req/s` throttling/outage or post-`2026-12-31` schema drift failing staging E2E, `environment: staging` protection blocks, and local `./mydir` staleness) that need explicit documented mitigations.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Valid structural and architectural requirement under `feature-spec-standard.md`. Adding `## Risks & Mitigations` right after `## Non-Functional Requirements` satisfies the rubric and documents concrete operational mitigations.
*   ***Proposed Edit:***
    *   Location: After `## Non-Functional Requirements` (`line 154`)
    *   Change: Add `## Risks & Mitigations` covering: (1) shared staging project contention & queue serialization (`firebase-staging-pipeline` serializes same-repo workflow runs across `deploy` -> `e2e-test`; `migrate:prod` and `e2e/support/e2e.ts` `resetUserMedications` mutate shared staging state, mitigated by forward-compatible migrations and single-maintainer workflow); (2) external Giygas `3 req/s` throttling or outage during deployed staging E2E (`5s` timeout + `resource-exhausted` error surface + workflow failure visibility); (3) post-`2026-12-31` Giygas v1 schema drift (`prix: null` support and `warning` logging); (4) `environment: staging` GitHub deployment protection policy accidentally blocking automated PR deploys; (5) local `front/mydir` staleness on fresh clones or missing manual export (`yarn dev` graceful bootstrap via `seed-emulator.ts` + explicit `emulators:export`).

### [Issue A7] [`egm-zoom-out`, `egm-inventive-catalyst`, `egm-comprehension`, `egm-design`, `egm-implementation-readiness`, `egm-style`] - Severity: Major
*   **Affected Scope:** [Lines 118–120, 267–273](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L267-L273) (`Track 3`, `Detailed Implementation Plan #11`, `ReminderCreationDialog.vue`, `front/nuxt.config.ts`)
*   **Discrepancy Description:**
    1. `surface-variant` defaults to `#BDBDBD` in Vuetify 3 dark theme and `#424242` in light theme (`front/nuxt.config.ts#L140-L159`), breaking card/row contrast.
    2. `.glass-mesh-bg` (`ReminderCreationDialog.vue#L487`) fades to `rgba(255, 255, 255, 0)`, leaving a light halo in dark mode.
    3. Mixing `:global(.dark-mode)` alongside Vuetify `--v-theme-*` CSS variables adds a redundant theming mechanism, and Item 11 omits a concrete 1-to-1 replacement mapping table for every class/prop.
*   **Rationale:** Vuetify's `UserMenu.vue` theme switching updates `--v-theme-*` CSS variables dynamically inside teleported `<v-dialog>` portals without needing `:global(.dark-mode)`.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified `ReminderCreationDialog.vue` lines 19–286 and 475–578 plus `front/nuxt.config.ts` lines 138–161. Replacing `:global(.dark-mode)` and `surface-variant` with pure Vuetify `--v-theme-*` CSS variables and specifying a complete 1-to-1 class/prop table guarantees contrast across both themes and viewports.
*   ***Proposed Edit:***
    *   Location: Track 3 (`lines 118–120`) & Detailed Implementation Plan §11 (`lines 267–273`)
    *   Change: Remove `:global(.dark-mode)` and forbid `surface-variant`/`bg-surface-variant`; replace with explicit 1-to-1 mappings:
        - `.reminder-card` -> `background: rgba(var(--v-theme-surface), 0.94) !important;`
        - `.glass-mesh-bg` -> `radial-gradient(circle, rgba(var(--v-theme-primary), 0.1) 0%, rgba(var(--v-theme-primary), 0) 70%)`
        - `.bg-white-glass` -> `rgba(var(--v-theme-on-surface), 0.04) !important;`
        - `.bg-footer-glass` -> `rgba(var(--v-theme-surface), 0.72) !important;`
        - `.premium-input :deep(.v-field.v-field--focused)` -> `background-color: rgb(var(--v-theme-surface)) !important;`
        - `.dose-row:hover` -> `background: rgba(var(--v-theme-on-surface), 0.08) !important;`
        - `.mobile-dose-row:active` -> `background: rgba(var(--v-theme-on-surface), 0.08) !important;`
        - Mobile handle `<v-sheet>` -> `color="on-surface"` with `opacity-25` + `mx-auto` class separated from `color`
        - Step 2 `mode-card` inactive card -> `color` unset (`variant="tonal"` or custom `.mode-card` background `rgba(var(--v-theme-on-surface), 0.05)`) + inactive avatar `color="secondary"` or `rgba(var(--v-theme-on-surface), 0.12)`
        - Step 3 dose index avatar (`primary-lighten-5`), add-dose button (`primary-lighten-5`), and `mobile-qty-control` (`bg-primary-lighten-5`) -> Vuetify `variant="tonal"` + `color="primary"` / `.qty-control-surface` (`rgba(var(--v-theme-primary), 0.12)`)
        - Desktop `quantity-control` (`bg-grey-lighten-4`) -> `rgba(var(--v-theme-on-surface), 0.06)` rounded pill class
        - Step 1 Cancel button -> remove `color="grey-darken-1"`, keep `variant="outlined"` so `on-surface` renders legibly in dark mode.

### [Issue A8] [`egm-inventive-catalyst`, `egm-design`, `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`, `egm-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 125–145, 192, 275–291](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L275-L291) (`Track 4`, `Detailed Implementation Plan #12–13`, `front/package.json`)
*   **Discrepancy Description:**
    1. Importing `back/src/infrastructure/config/firebase.ts` initializes `new GoogleGenAI(...)` even without `GEMINI_API_KEY`; `seed-emulator.ts` needs direct `firebase-admin` init.
    2. Required Firestore fields/types queried by stores/adapters (`medications`: `medicationId`, `uid`, `email`, `name`, `bareCode`, `expiryDate`, `expired`, `quantity`, `unitsPerBox`, `numberOfBoxes`, `image`, `details`, `createdAt`, `updatedAt`; `reminders`: `reminderId`, `userId`, `medName`, `medicationId`, `quantity`, `sicknessName`, `scheduledTime` `Timestamp`, `status`, `createdAt` `Timestamp`; `users/{uid}`: `uid`, `userId`, `displayName`, `email`, `role: 'normal'`, `lastUpdated`), deterministic doc IDs, relative offsets, and default dev user credentials are omitted.
    3. Mutating every non-E2E account in `auth.listUsers()` on every `yarn dev` boot overwrites manual edits unless idempotent creation (`create`/skip if doc exists) or a dedicated dev user is used.
    4. `emulators:export ./mydir` lacks `--force`; fresh clones lack gitignored `front/mydir` (causing `--import=./mydir` to fail); and `GoogleAuthProvider` (`signInWithPopup`) login in Auth Emulator is undocumented.
*   **Rationale:** Developers expect saved non-E2E local users to be populated immediately without losing custom UI edits on restart, and fresh clones must boot cleanly without manual folder creation.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Keep the user-requested behavior of populating saved local non-E2E accounts (or creating `dev-local-user` / `dev@mypills.local` if none exist) by using deterministic seed doc IDs written only when absent (skipping overwrites if already present so UI edits survive restarts!), initialize `firebase-admin/app` + `getAuth()`/`getFirestore()` directly (avoiding `GoogleGenAI` in `config/firebase.ts`), specify complete Firestore field schemas & `Timestamp`s & relative offsets (`+180d`, `-60d`, `+1d`, `-1d`), add `--force` to `emulators:export`, wrap `--import=./mydir` conditionally when `./mydir` exists, and document Auth Emulator popup login.
*   ***Proposed Edit:***
    *   Location: Track 4 (`lines 125–145`), Detailed Implementation Plan §12–13 (`lines 275–291`)
    *   Change: Specify direct `firebase-admin` initialization; deterministic default user (`uid: 'local-dev-user'`, `email: 'dev@mypills.local'`, `displayName: 'Local Dev User'`, `role: 'normal'`); non-destructive `seedIfMissing` / `docRef.create` (ignoring `ALREADY_EXISTS` or checking `exists`) on fixed seed IDs for non-E2E Auth users; full schemas for `users`, valid/expired `medications` (`+180d` / `-60d`, `createdAt`/`updatedAt`), and `reminders` (`scheduledTime`/`createdAt` Firestore `Timestamp`s, `medName`, `medicationId`, `quantity`, `sicknessName`, `userId`, `status`); `"emulators:export": "firebase emulators:export --force ./mydir"`; conditional `[ -d ./mydir ] && echo --import=./mydir` (or shell wrapper inside `dev`) so fresh clones boot without error; and note Auth Emulator `GoogleAuthProvider` sign-in account selection in `README.md`.

### [Issue A9] [`egm-zoom-out`, `egm-comprehension`, `egm-design`, `egm-implementation-readiness`, `egm-style`] - Severity: Major
*   **Affected Scope:** [Lines 97, 107–108, 114, 216, 222, 234, 258, 264](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L216-L265) (`Track 2`, `Detailed Implementation Plan #3, #4, #6, #9, #10`)
*   **Discrepancy Description:**
    1. `ExternalApiErrorMeta.warnings?: string[]`, `APIPresentation.prixPublic`, and `honorairesDispensation` are never populated or consumed anywhere in backend/frontend (YAGNI).
    2. Track 2 mentions `"v1 warnings/drift"` without documenting the observed `/v1/medicaments/60234100` contract (`elementPharmaceutique`, `cip13` numeric contract, `prix: number | null`, HTTP `warning: 299` deprecation header) or exact `logger.warn` message/non-2xx behavior (`response.headers.get('warning')`).
    3. Item 10 hedges with `"(plus safe optional fallback for empty presentations if needed)"` even though `InfoDialog.vue#L102` already guards the block with `v-if="mainPresentation"`.
*   **Rationale:** Specifying only consumed fields and exact `warning` header logging removes speculative code and implementation ambiguity.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified `InfoDialog.vue#L102` already uses `v-if="mainPresentation"`, and verified `/v1/medicaments/60234100` fields in `giygas-api-adapter.ts` + `medicationApi.ts`. Drop the three unused YAGNI fields, document the observed `/v1/medicaments/60234100` response contract and exact `logger.warn` structure, and remove the Item 10 hedge.
*   ***Proposed Edit:***
    *   Location: Track 2 (`lines 97`, `107–108`, `114`), Detailed Plan §3, §4, §6, §9, §10 (`lines 216`, `222`, `234`, `258`, `264`)
    *   Change: Remove `warnings?: string[]` from Item 3 and remove `prixPublic`/`honorairesDispensation` from Track 2 & Item 6; specify `response.headers.get('warning')` check on responses (logging via `logger.warn('External medication API deprecation warning', { cis: cisValue, status: response.status, warning })`), summarize verified `/v1/medicaments/60234100` fields (`elementPharmaceutique`, `presentation[].cip13` numeric, `presentation[].prix: number | null`), and replace Item 10's parenthetical hedge with an explicit note that `InfoDialog.vue#L102` (`v-if="mainPresentation"`) already handles empty presentations.

### [Issue A10] [`egm-comprehension`, `egm-structural`, `egm-style`, `egm-design`, `egm-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 11, 15–18, 22–26, 45, 55–57, 83, 86, 157–194, 304](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L157-L194) (`Overview`, `The Problem`, `Goals`, `CUJ 1 & 3`, `Track 1`, `Alternatives Considered`, `Verification Plan`)
*   **Discrepancy Description:**
    1. Alternatives A–D begin `Reason for Rejection` with unlinked `"Rejected by author:"` / `"Rejected by author and design review:"` attributions (violating `feature-spec-standard.md` Alternatives Rule).
    2. Line 193 makes an uncalibrated absolute claim (`"guarantees test data survives abrupt exits"`).
    3. Line 185 states `"RGBA hex"` (contradictory syntax); line 83 retains an undecided `"or"`; CUJ 3 (`lines 55–57`) has a `When` fragment and dark/light `Then` mismatch.
    4. Undefined internal references (`"Phase A"`, `migrate:prod` looking like production mutation during staging deploy) and missing command in Verification Plan line 304 (`"Validate YAML syntax"`).
    5. Terminology drift (`modal`/`dialog`, `"night (dark) mode"`, `Sickness`/`Treatment`, overloaded `"live"`).
*   **Rationale:** Technical design specifications must be self-contained, calibrated, and free of unlinked attributions or ambiguous terms.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Every item is directly observable in `docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md`. Fixing them brings `FeatureRange` and `Verification Plan` into compliance with `feature-spec-standard.md` and `egm-style`.
*   ***Proposed Edit:***
    *   Location: Lines `11`, `15–18`, `22–26`, `45`, `55–57`, `83`, `86`, `163`, `169`, `175`, `181`, `185`, `193`, `304`
    *   Change: Remove unlinked attribution prefixes from Alternatives A–D; rewrite line 193 to `"prevents abrupt dev exits from overwriting ./mydir and repopulates deterministic dev fixtures on startup"`; replace `"RGBA hex"` -> `"hardcoded light-mode color rules"`; fix CUJ 3 `When` and scope `Given`/`Then` consistently; remove `"in Phase A"` on line 15 and clarify `migrate:prod` (`fireway migrate` against non-emulator live Firebase projects via service-account credentials); resolve line 83's `"or"` via A1; replace `"Validate YAML syntax"` at line 304 with `ruby -ryaml -e "YAML.load_file('.github/workflows/firebase-hosting-pull-request.yml')"` (and `actionlint` if installed); standardize on `dialog`, `dark mode`, `treatment` (`sicknessName`), and `deployed staging`.

### [Issue A11] [`egm-inventive-catalyst`, `egm-zoom-out`] - Severity: Nit
*   **Affected Scope:** [Lines 97, 222](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L222) (`Track 2`, `Detailed Implementation Plan #4`)
*   **Discrepancy Description:** Calling `logger.warn` on every `200 OK` carrying the pre-`2026-12-31` deprecation `warning` header generates per-request log noise in Cloud Functions.
*   **Rationale:** Deduplicating warning values per Cloud Function instance (`Set<string>`) preserves visibility without flooding logs on every barcode scan.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Small, worthwhile improvement that keeps telemetry readable.
*   ***Proposed Edit:***
    *   Location: Detailed Implementation Plan §4 (`line 222`) & §9 (`line 258`)
    *   Change: Specify an instance-level `Set<string>` (`seenWarnings`) in `GiygasApiAdapter` so each distinct `warning` header logs once at `warn` per cold start (with unit test reset/verification).

### [Issue A12] [`egm-design`, `egm-inventive-catalyst`, `egm-zoom-out`] - Severity: Nit
*   **Affected Scope:** [Lines 126–130, 138, 288](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L288-L289) (`Track 4`, `Detailed Implementation Plan #13`, `front/package.json#L12`)
*   **Discrepancy Description:**
    1. `lsof -t -i:... | xargs kill -9` exits non-zero on macOS when no ports are listening.
    2. Sequential `yarn --cwd ../back build &&` stops background `tsc` watch recompilation while `nuxi dev` runs (though `back/package.json#L8` already has `build:watch`).
*   **Rationale:** Guarding empty `lsof` output prevents confusing errors from `yarn kill`; dropping background `&` in `dev` intentionally prioritizes clean sequential startup without extra multi-process complexity inside `emulators:exec`.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** `PROPOSE FIX` for the `yarn kill` empty-PID guard in `front/package.json#L12`; keep `yarn dev` single-command without adding parallel `build:watch` inside `emulators:exec` (developers run `yarn --cwd back build:watch` in another terminal if desired) to keep process shutdown predictable.
*   ***Proposed Edit:***
    *   Location: Detailed Implementation Plan §13 (`line 289`)
    *   Change: Specify guarding empty `lsof` output in `kill` (`pids=$(lsof -t -i:8080 -i:3000 -i:6006 -i:4400 -i:4500 -i:9150 -i:9099 -i:5000 -i:5001 -i:4000 -i:9229 -i:9199); [ -n "$pids" ] && kill -9 $pids || true`).

### [Issue A13] [`egm-design`, `egm-implementation-readiness`, `egm-codebase-details`] - Severity: Nit
*   **Affected Scope:** [Lines 114, 251–258](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L251-L258) (`Track 2`, `Detailed Implementation Plan #9`, `get-medication-details.spec.ts#L104-L141`)
*   **Discrepancy Description:** Track 2 line 114 omits `mapper.spec.ts` and `get-details/index.spec.ts`; Item 9 does not explicitly mention that `get-medication-details.spec.ts` `driftedResponse` also tests `prix: '1.15'` (which changes from `0` to `null` under the new mapper rule) and that `giygas-api-adapter.live.spec.ts` needs no code change unless asserting nullable `prix`.
*   **Rationale:** Keeping Track 2 and Item 9 aligned prevents test surprises during implementation.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Quick precision edit verified against `get-medication-details.spec.ts`.
*   ***Proposed Edit:***
    *   Location: Track 2 (`line 114`) & Detailed Implementation Plan §9 (`lines 253–258`)
    *   Change: List `mapper.spec.ts` and `get-details/index.spec.ts` in line 114; clarify in Item 9 that both `prix: null` and non-numeric `prix: '1.15'` in `get-medication-details.spec.ts` map to `price: null`, and mark `giygas-api-adapter.live.spec.ts` as run/verify-only.

### [Issue A14] [`egm-structural`, `egm-style`, `egm-zoom-out`] - Severity: Nit
*   **Affected Scope:** [Lines 37, 51, 118, 199, 210, 288–290](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L199) (`Open Questions`, `CUJ 2`, `Track 3`, `Detailed Implementation Plan`)
*   **Discrepancy Description:**
    - CUJ 2 (`line 51`) embeds its `429`/error branch in a single `Then`.
    - Track 3 (`line 118`) uses a single-item numbered list (`1.`).
    - `./concepts_brief.md` (`line 37`) is unlinked and workspace-local; heading `Target Files to Create/Modify` (`line 199`) omits `/Delete`; `./.github/...` and `./README.md` (`lines 210`, `290`) use inconsistent `./` prefixes; Item 13 uses `...` inside `"from"` and writes `"to kill"` instead of `"to the kill script"`.
    - Minor formatting inconsistencies in bold-colon placement and bullet indentation.
*   **Rationale:** Consistent structure and formatting improve readability across sections.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Low-risk editorial polish.
*   ***Proposed Edit:***
    *   Location: Lines `37`, `51`, `118`, `199`, `210`, `288–290`, and list/bold colons across lines `3–194`
    *   Change: Split CUJ 2's error/429 fallback into CUJ 2b (or separate bullet); convert Track 3's single `1.` into prose/bullet list; clarify line 37 without broken repo link (`brainstormed in working notes (concepts_brief.md)`); rename heading at line 199 to `Target Files to Create/Modify/Delete`; drop `./` on lines 210 and 290; show full verbatim target `dev` command on line 288 and write `"to the kill script"` on line 289; normalize bold-colon and bullet indentation.

### [Issue A15] [`egm-style`, `egm-zoom-out`] - Severity: Nit
*   **Affected Scope:** [Lines 11, 15–16, 23, 26, 45, 63, 86, 107, 119, 144–145, 161, 174, 180, 205, 222, 229, 247, 265](file:///Users/utilisateur/projects/mypills-front/docs/designs/staging-e2e-giygas-v1-dark-mode-and-emulator-seed.md#L11) (`Throughout FeatureRange & DetailedRange`)
*   **Discrepancy Description:** Filler adverbs/buzzwords (`cleanly`, `accurately`, `fast`, `showcase`, `immediately`, `quickly`, `Functions packaging hygiene`), dense 55–65 word sentences (`lines 11, 26, 119`), UK `"non-cancelling"` mixed with US `"serialized"`/`"normalization"`, and redundant `"absent or unreturned"` (`line 180`).
*   **Rationale:** Crisp, objective technical prose improves precision and skimmability.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Easy cleanup applied across the edited sections.
*   ***Proposed Edit:***
    *   Location: Lines noted above across `FeatureRange` and `DetailedRange`
    *   Change: Delete filler adverbs (`cleanly`, `accurately`, `fast` -> `without retry loops`, `immediately`, `quickly`, `showcase` -> `display`), replace `"Functions packaging hygiene"` with `"excluding .env secrets from deployed Functions artifacts"`, split long sentences at lines 11, 26, and 119, use `"non-canceling"` consistently, and simplify `"absent or unreturned"` to `"absent"`.
