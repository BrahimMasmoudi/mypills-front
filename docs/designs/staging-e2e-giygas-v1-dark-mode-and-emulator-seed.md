# PR Staging E2E, Giygas v1 Migration, Dark Mode Reminder Dialog, and Emulator Seed Persistence

*   **Author:** BrahimMasmoudi
*   **Status:** Implemented
*   **Date:** 2026-12-01

--------------------------------------------------------------------------------

## Overview

This change restores automated pull-request staging deployments and deployed staging E2E verification while fixing three developer- and user-facing defects across `mypills-front`. First, it migrates French medication barcode lookups after the Giygas API moved endpoints under `/v1/`. Second, it replaces hardcoded light styling in the reminder creation dialog with theme variables for dark-mode legibility. Third, it removes empty-state overwrites from local emulator shutdowns and seeds repeatable test data.

## The Problem

1. **Pull requests no longer deploy to or verify deployed staging:** A prior workflow change limited `.github/workflows/firebase-hosting-pull-request.yml` to local Firebase Emulators, while deploying to `my-pills-staging-460b5` and running Cypress against `https://my-pills-staging-460b5.web.app/` requires manually triggering `.github/workflows/firebase-hosting-staging.yml`. Feature branches therefore lack automatic staging hosting and Cypress verification during PR review.
2. **Barcode scans fail for valid French medications such as Doliprane:** `GiygasApiAdapter` queries `https://medicaments-api.giygas.dev/medicament/id/{cis}`, which now returns HTTP `410 Gone` because the upstream API moved its routes under `/v1/medicaments/{cis}`. Every lookup falls back to manual entry instead of pre-filling medication details. Additionally, the `/v1/` response warns that missing `prix` values will return `null` instead of `0` after `2026-12-31`, whereas backend and frontend DTOs and UI currently assume `price` is always a `number`.
3. **Create Reminder dialog is unreadable in dark mode:** When users switch to dark mode, Vuetify applies dark-theme foreground text colors, but `ReminderCreationDialog.vue` hardcodes white and light-grey card, input, row, and footer backgrounds (`rgba(255, 255, 255, ...)` and `grey-lighten-4` / `primary-lighten-5`). Light foreground text renders over bright white/grey surfaces.
4. **Local emulator data can be wiped on abrupt shutdown and lacks seeded state:** In `front/package.json`, `yarn dev` launches `yarn --cwd ../back build &` concurrently and runs `firebase emulators:exec --import=./mydir --export-on-exit mydir ...`, while `yarn kill` terminates processes with `kill -9`. Exiting before emulators finish importing triggers `--export-on-exit mydir` over the same import directory, overwriting `front/mydir` with empty collections and erasing saved user accounts, valid and expired medications, treatment names, and reminders.

## Goals

*   Restore PR-triggered deployment to Firebase Staging (`my-pills-staging-460b5`) and Chrome Cypress verification against `https://my-pills-staging-460b5.web.app/` in `.github/workflows/firebase-hosting-pull-request.yml`, deleting `.github/workflows/firebase-hosting-staging.yml` while preserving pre-deploy lint, typecheck, and unit-test gates.
*   Protect staging CI runs against overlapping back-to-back pushes via non-canceling workflow-level concurrency (while keeping `deploy` and `e2e-test` separate so failed E2E runs retry without rebuilding), restrict `staging` secrets to same-repository pull requests and `workflow_dispatch`, and store temporary service-account files outside `back/`.
*   Migrate `GiygasApiAdapter` and `toMedicationDto` to `https://medicaments-api.giygas.dev/v1/medicaments/{cis}` without adding secondary external APIs or Firestore caching, widen `price` to `number | null` across backend and frontend types, and display `_` in `InfoDialog.vue` when `price` is `null`.
*   Replace hardcoded light backgrounds and colors in `ReminderCreationDialog.vue` with Vuetify theme CSS variables and surface/tonal variants so every step of the dialog stays legible across Vuetify light and dark themes on desktop and mobile viewports.
*   Fix `front/package.json` `dev` (`&` to `&&`) and `kill` scripts, decouple conditional read-only `--import=./mydir` from `--export-on-exit mydir` in `dev`, and add an idempotent emulator-only seed script populating saved local non-E2E accounts with user profiles, valid and expired medications, treatment names (`sicknessName`), and reminders.

## Non-Goals

*   Adding Firestore caching of Giygas API responses or adding another external medication database fallback.
*   Provisioning per-branch Firebase projects or Firebase Hosting preview channels alongside separate Cloud Functions environments.
*   Refactoring dark-mode styling in sibling dialogs (`DocumentScannerDialog.vue`) or `front/app/layouts/default.vue`.
*   Modifying production deployment targets in `firebase-hosting-merge.yml` or running seed scripts against staging or production Firebase projects.

## Open Questions

None. Key workflow, nullable price, dark-mode, and emulator persistence choices were recorded during brainstorming in working notes (`concepts_brief.md`).

## Critical User Journeys (CUJs)

### CUJ 1: PR Push Deploys and Verifies Staging Automatically

*   **Given:** A maintainer pushes commits to a same-repository pull request branch targeting `main`.
*   **When:** GitHub Actions triggers `.github/workflows/firebase-hosting-pull-request.yml`.
*   **Then:** CI installs dependencies and passes backend/frontend static checks, unit tests (`lint`, `typecheck`, `vitest`, offline `jest`), and `e2e` typecheck first; next, a workflow-serialized `deploy` job generates the staging bundle, runs `yarn migrate:prod` against `my-pills-staging-460b5`, and deploys `functions`, `hosting`, `firestore`, and `storage`; finally, `e2e-test` runs Chrome Cypress against `https://my-pills-staging-460b5.web.app/`.

### CUJ 2a: Scanning Doliprane Resolves v1 Details and Nullable Prices

*   **Given:** An authenticated user opens the Create Medication dialog and scans a Doliprane GS1/CIP13 barcode mapped to CIS `60234100`.
*   **When:** The client invokes `getMedicationDetails` and `GiygasApiAdapter` requests `https://medicaments-api.giygas.dev/v1/medicaments/60234100`.
*   **Then:** Medication details (`DOLIPRANE 1000 mg, comprimé`, presentations, dosage, refund rate) pre-fill the dialog, and presentations whose `prix` is `null` retain `price: null` and render `_` in `InfoDialog.vue`.

### CUJ 2b: External Lookup Failure Preserves Manual Entry Fallback

*   **Given:** An authenticated user scans a barcode in the Create Medication dialog.
*   **When:** `GiygasApiAdapter` receives `HTTP 429` (`RATE_LIMITED`), a timeout, or another non-2xx upstream error (`HttpsError('resource-exhausted' | 'deadline-exceeded' | 'unavailable')`).
*   **Then:** The UI displays the error toast and keeps the scanned barcode and expiry date populated for manual entry.

### CUJ 3: Creating a Reminder in Dark Mode

*   **Given:** A user switches the application theme to dark mode via the user menu and opens the Create Reminder dialog on desktop or mobile.
*   **When:** The user selects treatment and medication (Step 1), toggles long-term duration and dates (Step 2), and adds or adjusts scheduled doses (Step 3).
*   **Then:** Dialog surfaces, inactive/hover cards, focused inputs, quantity badges, and action buttons render on dark Vuetify surface variables with legible foreground contrast on both desktop and mobile viewports.

### CUJ 4: Starting and Stopping Local Dev Preserves Test Data

*   **Given:** A developer runs `yarn dev` in `front/` locally against Firebase Emulators (with or without an existing `front/mydir/auth_export` snapshot) and later exits abruptly with `Ctrl+C` or `yarn kill`.
*   **When:** `front/package.json` builds `back` sequentially before starting emulators, imports `./mydir` if present without overwriting on exit, runs migrations, and runs `yarn --cwd ../back seed`.
*   **Then:** Abrupt exits never overwrite `front/mydir` with empty collections; saved non-E2E local users have valid and expired medications, treatment names, and reminders populated on every dev startup without overwriting manual edits to existing documents, and snapshots are written only when running `yarn emulators:export` explicitly.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

The design spans four independent tracks coordinated across CI workflows, backend Cloud Functions adapters/DTOs, frontend UI components, and local emulator scripts.

```text
+-----------------------+     +------------------------------+     +--------------------------+     +----------------------+
| Pull Request (GitHub) | --> | Jobs 1-2: install & test     | --> | Job 3: deploy (staging)  | --> | Job 4: e2e-test      |
| Same-repo / Dispatch  |     | back lint/tsc/build/jest     |     | staging nuxi generate    |     | Chrome Cypress vs    |
| (workflow serialized) |     | front lint/vue-tsc/vitest    |     | migrate:prod + deploy    |     | staging Hosting URL  |
|                       |     | front check build (no secret)|     | (same-repo/dispatch only)|     | (independent retry)  |
+-----------------------+     +------------------------------+     +--------------------------+     +----------------------+
```

### Track 1: Consolidated PR Staging CI/CD Flow

1. **Single PR Workflow (`.github/workflows/firebase-hosting-pull-request.yml`):**
   * Retain `install` (`front`, `back`, `e2e` with `CYPRESS_INSTALL_BINARY=0`) and secret-free `test` (`back` `lint`/`typecheck`/`build`/`test`, `front` `nuxi prepare`/`lint`/`typecheck`/`test` plus public-config `generate` check build, `e2e` `typecheck`) so broken code fails before reaching staging and external fork PRs never touch `staging` secrets. Omit inter-job `back-lib`/`front-public` artifact transfers because `firebase.json` `functions.predeploy` already compiles `back` and `deploy` builds staging `front/.output/public` directly.
   * Run downstream `deploy` (`needs: test`, `environment: staging`) to build staging `front/.output/public` (`NODE_ENV: production`, `ENVIRONMENT: staging`, `NUXT_PUBLIC_USE_EMULATORS: 'false'`, and staging secrets), run `yarn migrate:prod` (`fireway migrate` targeting a non-emulator Firebase project via `GCLOUD_PROJECT: my-pills-staging-460b5` and service-account credentials), write `back/.env` (`GEMINI_API_KEY`), deploy `functions,hosting,firestore,storage` to `my-pills-staging-460b5`, and clean up both `$RUNNER_TEMP/staging-sa.json` and `back/.env` in an `if: always()` step before `e2e-test`.
   * Run downstream `e2e-test` (`needs: deploy`, `environment: staging`, `browser: chrome`) separately from `deploy` so failed Cypress runs can be retried via GitHub Actions "Re-run failed jobs" against `https://my-pills-staging-460b5.web.app/` without rebuilding or redeploying staging.
   * Gate both `deploy` and `e2e-test` with `if: github.event_name == 'workflow_dispatch' || github.event.pull_request.head.repo.full_name == github.repository`.
   * Serialize same-repo/manual workflow runs at the workflow level using non-canceling concurrency (`group: ${{ (github.event_name == 'workflow_dispatch' || github.event.pull_request.head.repo.full_name == github.repository) && 'firebase-staging-pipeline' || format('fork-{0}', github.ref) }}`, `cancel-in-progress: false`) so back-to-back pushes never allow a second run's `deploy` to overwrite staging while a prior run's `e2e-test` is still running.
2. **Retire Standalone Manual Staging Workflow:** Delete `.github/workflows/firebase-hosting-staging.yml` and add `workflow_dispatch` alongside `on: pull_request` in `.github/workflows/firebase-hosting-pull-request.yml`.

### Track 2: Giygas API v1 Migration & Nullable Price Handling

```text
Client Scan (cip13)
  -> getMedicationDetails onCall
    -> FirestoreCisLookupAdapter (cip_to_cis/{cip13} -> cis)
      -> GiygasApiAdapter: GET https://medicaments-api.giygas.dev/v1/medicaments/{cis}
           |-- 200 OK -> validate elementPharmaceutique (non-empty string), deduplicated warning log
           |          -> toMedicationDto(): map numeric prix or null
           |          -> UI InfoDialog renders "${price} €" or "_" when price == null
           |-- 404    -> Error('NOT_FOUND_IN_DB') -> HttpsError('not-found') -> manual fallback
           |-- 429    -> ExternalApiError('RATE_LIMITED', status 429) -> HttpsError('resource-exhausted') -> manual fallback
           +-- Other  -> ExternalApiError (TIMEOUT/HTTP_ERROR/NETWORK_ERROR/SCHEMA_ERROR) -> HttpsError -> manual fallback
```

1. **Adapter (`back/src/infrastructure/adapters/external/giygas-api-adapter.ts` & `external-api-error.ts`):**
   * Change request URL from `/medicament/id/${cisValue}` to `https://medicaments-api.giygas.dev/v1/medicaments/${cisValue}`. Verified `/v1/medicaments/60234100` contract (`HTTP 200`): preserves `elementPharmaceutique`, `presentation[].cip13` (numeric), and `presentation[].prix` (`number | null`), accompanied by an HTTP `warning` header (`299 - "...prix..."` deprecation notice until `2026-12-31`).
   * Add `RATE_LIMITED` to `ExternalApiErrorKind` and `retryAfter?: string` to `ExternalApiErrorMeta`; handle `HTTP 429` without retries by throwing `ExternalApiError('RATE_LIMITED', ...)`, and map `RATE_LIMITED` in `back/src/infrastructure/entry-points/medication/get-details/index.ts` to `HttpsError('resource-exhausted', 'External medication service rate limited')`.
   * Check `response.headers.get('warning')` on responses (`200` and non-2xx) and log via `logger.warn('External medication API deprecation warning', { cis: cisValue, status: response.status, warning })`, deduplicated per adapter instance (`seenWarnings: Set<string>`) so repeated scans do not flood logs.
   * Widen `APIPresentation['prix']` in `back/src/types/medicationApi.ts` to `number | null`, keeping the 5-second `AbortSignal.timeout`, standard TLS, `NOT_FOUND_IN_DB` on `404`, and zero Firestore cache or secondary external API fallback.
2. **Nullable `price` Propagation (`back` + `front`):**
   * Update `toMedicationDto` in `back/src/utils/mapper.ts` so `price` resolves to `p.prix` when `typeof p.prix === 'number' && Number.isFinite(p.prix)` and `null` otherwise (replacing the `0` fallback).
   * Update `price: number | null` in `back/src/types/medicationDto.ts`, `back/src/domain/entities/medication.ts`, and `front/app/types/api.ts`.
   * Update `front/app/components/molecules/medications/InfoDialog.vue` so the presentation price renders `_` when `mainPresentation.price == null` and `${mainPresentation.price} €` when numeric.
   * Update `giygas-api-adapter.spec.ts`, `get-details/index.spec.ts`, `get-medication-details.spec.ts`, `mapper.spec.ts`, and verify `giygas-api-adapter.live.spec.ts` against `/v1/medicaments/60234100`.

### Track 3: Dark Mode Fix in `ReminderCreationDialog.vue`

Replace hardcoded light backgrounds and light-only Vuetify color utilities in `front/app/components/molecules/reminder/ReminderCreationDialog.vue` using Vuetify theme CSS variables and surface/tonal variants exclusively:
*   Because Vuetify `<v-dialog>` renders via Teleport portals outside layout DOM wrappers and `UserMenu.vue` keeps `--v-theme-*` CSS variables synced across themes, CSS rules in `ReminderCreationDialog.vue` must use `rgb(var(--v-theme-surface))`, `rgba(var(--v-theme-surface), ...)`, `rgba(var(--v-theme-on-surface), ...)`, and `rgba(var(--v-theme-primary), ...)` with zero `:global(.dark-mode)` rules.
*   Forbid `surface-variant` / `bg-surface-variant` (which Vuetify 3 defaults to light grey `#BDBDBD` in dark mode and dark grey `#424242` in light mode) and update `.glass-mesh-bg` fade stops from `rgba(255, 255, 255, 0)` to `rgba(var(--v-theme-primary), 0)`.

### Track 4: Emulator Dev Safety & Idempotent Seed Script

```text
yarn dev (front/)
  1. yarn --cwd ../back build        (sequential via &&, not background &)
  2. firebase emulators:exec [if -d ./mydir: --import=./mydir] --ui --only firestore,auth,functions,storage
       a. yarn --cwd ../back migrate (v1..v9 migrations)
       b. yarn --cwd ../back seed    (emulator-guarded insert-if-missing for saved non-E2E users)
       c. nuxi dev                   (abrupt exit never overwrites ./mydir)

Optional snapshot save: yarn emulators:export  (explicit --force manual export to ./mydir)
```

1. **Non-Destructive Emulator Dev Scripts (`front/package.json`):**
   * Replace `yarn --cwd ../back build &` with sequential `yarn --cwd ../back build &&`.
   * Remove `--export-on-exit mydir` from `dev` and pass `--import=./mydir` conditionally only when `./mydir` exists (so fresh clones without gitignored `./mydir` start without error and abrupt `Ctrl+C` / `yarn kill` exits never overwrite `./mydir`); add `"emulators:export": "firebase emulators:export --force ./mydir"`.
   * Add port `9199` (Storage emulator) and an empty-PID guard to `yarn kill`.
2. **Idempotent Emulator Seed Command (`back/scripts/seed-emulator.ts` + `back/package.json` `seed`):**
   * Place the script at `back/scripts/seed-emulator.ts` (outside `back/src/`, matching `back/migrations/`, so `back/tsconfig.build.json` `include: ["src"]` never compiles it into `back/lib/` Cloud Functions bundles).
   * Validate that both `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` are set and target `127.0.0.1` or `localhost` (exiting non-zero otherwise), and initialize `firebase-admin/app`, `getAuth()`, and `getFirestore()` directly with `projectId: process.env.GCLOUD_PROJECT || 'my-pills-staging-460b5'` (matching `.firebaserc` `default` / `singleProjectMode: true`, and avoiding `back/src/infrastructure/config/firebase.ts`'s top-level `GoogleGenAI` client).
   * List Auth Emulator users (`auth.listUsers()`), exclude the Cypress user (`test-user-123` / `test.test@test.com`), and create a deterministic fallback local user (`uid: 'local-dev-user'`, `email: 'dev@mypills.local'`, `displayName: 'Local Dev User'`) if no non-E2E users remain.
   * For each target non-E2E user, seed missing deterministic documents non-destructively (checking existence or using `create()` ignoring `ALREADY_EXISTS` so user edits survive restarts):
     * `users/{uid}` profile (`uid`, `userId`, `displayName`, `email`, `role: 'normal'`, `lastUpdated: Timestamp.now()`).
     * Valid and expired `medications` (`createdAt`, `updatedAt`, `medicationId`, `uid`, `email`, `name`, `bareCode`, `expiryDate`, `expired`, `quantity`, `unitsPerBox`, `numberOfBoxes`, `image`, `details` including a `price: null` presentation to display `_`), using relative offsets (`+180d` / `-60d`) so `useMedicationsStore` queries (`where('email', '==', ...)` + `orderBy('createdAt', 'desc')`) and backend `uid` ownership checks both match.
     * Multiple `reminders` (`reminderId`, `userId`, `medName`, `medicationId`, `sicknessName`, `quantity`, `scheduledTime` Firestore `Timestamp`, `status` `'pending' | 'done'`, `createdAt` Firestore `Timestamp`) matching `useReminderStore` (`where('userId', '==', ...)` + `orderBy('scheduledTime', 'desc')`) and `FirestoreReminderRepositoryAdapter.delete`.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Secret Handling:** Staging service-account JSON and `back/.env` secrets must never persist in the repository workspace (`$RUNNER_TEMP/staging-sa.json` and `back/.env` cleaned up with `if: always()`); external fork PRs run without access to `environment: staging` secrets. Local emulator seeding must abort unless both `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` are set and loopback-bound.
*   **Resilience & Failure Isolation:** Giygas `HTTP 429` or upstream errors fail within the 5-second timeout without retry amplification and preserve scanned barcode and expiry data in `CreateMedicationDialog.vue` for manual entry.
*   **UI Contrast & Theme Parity:** `ReminderCreationDialog.vue` controls, cards, and inputs maintain readable foreground-to-background contrast across both Vuetify light and dark themes on mobile and desktop viewports.

## Risks & Mitigations

*   **Shared Mutable Staging Project Across Branches (`my-pills-staging-460b5`):** Concurrent pushes, forward-only `yarn migrate:prod` scripts, and E2E cleanup tasks (`resetUserMedications` in `e2e/support/e2e.ts`) operate on one shared staging project. Mitigated by workflow-level `firebase-staging-pipeline` serialization (`cancel-in-progress: false`), additive/backward-compatible migrations, and single-maintainer repository ownership.
*   **External Giygas `3 req/s` Throttling or Outage During Staging E2E:** Because Cypress E2E runs against deployed staging without caching or fallback APIs, upstream rate limits (`HTTP 429`) or downtime will fail medication-scan assertions. Mitigated by enforcing a 5-second timeout, returning explicit `resource-exhausted` errors cleanly to the manual-entry UI, and isolating E2E failures in the separate `e2e-test` job so retries do not redeploy staging.
*   **Post-`2026-12-31` Giygas v1 Schema Evolution:** Upstream notices warn that `prix` returns `null` after `2026-12-31` and future fields may drift. Mitigated by widening `price` to `number | null`, validating `elementPharmaceutique`, and logging deduplicated HTTP `warning` headers at `warn` level.
*   **GitHub `staging` Environment Protection Rules:** Adding manual reviewers or restricted branch rules on GitHub's `staging` environment would stall automated PR staging runs. Mitigated by keeping `environment: staging` open to same-repository branches without manual approval gates.
*   **Local `front/mydir` Absence or Stale Manual Snapshots:** Fresh clones lack gitignored `front/mydir`, and manual changes are not auto-saved on shutdown. Mitigated by making `--import=./mydir` conditional in `dev`, automatically seeding baseline records on startup, and providing `yarn emulators:export`.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Revert PR Workflow Byte-for-Byte to `main` (Dropping Static/Unit Gates)

*   **Pros:** Restores original `main` YAML with zero workflow restructuring.
*   **Cons:** Removes backend/frontend `lint`, `typecheck`, `vitest`, and `e2e` `typecheck` gates before staging deploy, leaks `back/serviceAccountKey.json` into the workspace during runs, leaves `browser: firefox` mismatched with the Chrome summary title, and allows unserialized consecutive pushes to collide on `my-pills-staging-460b5`.
*   **Reason for Rejection:** Pre-deploy static and unit checks catch compile, lint, and contract regressions before modifying deployed staging, while workflow-serialized `deploy` and `e2e-test` jobs still provide automatic staging hosting and verification.

### Alternative B: Keep Manual Staging Workflow or Use Firebase Hosting Preview Channels Only

*   **Pros:** Isolates static PR previews without sharing staging Hosting files across concurrent branches.
*   **Cons:** Hosting preview channels do not isolate Cloud Functions (`europe-west3`), Firestore rules, or `fireway` migrations, so backend changes such as Giygas API v1 migration still fail or hit stale functions; manual `workflow_dispatch` alone does not automatically host and verify PR branches on staging.
*   **Reason for Rejection:** Every PR branch must be automatically hosted on staging with matching backend Functions/migrations and verified with Cypress against staging.

### Alternative C: Add Secondary External Medication API or Firestore Lookup Cache

*   **Pros:** Shields repeat scans against `medicaments-api.giygas.dev` downtime or `3 req/s` rate limits.
*   **Cons:** Introduces stale-cache invalidation complexity, additional Firestore storage writes, and mismatched response normalization between external providers.
*   **Reason for Rejection:** Lookups must come from `medicaments-api.giygas.dev/v1/medicaments/{cis}` or trigger manual entry on failure without secondary APIs or caching.

### Alternative D: Coerce Missing `prix: null` to `0` Instead of Widening DTO Types

*   **Pros:** Keeps existing `price: number` interfaces unchanged across backend DTOs and frontend UI types.
*   **Cons:** Misleads users after `2026-12-31` by showing `0 €` for medications whose price is absent in the source API.
*   **Reason for Rejection:** Widening `price` to `number | null` across backend and frontend allows `InfoDialog.vue` to render `_` explicitly when price is absent.

### Alternative E: Duplicate `.v-theme--dark` Overrides in `ReminderCreationDialog.vue`

*   **Pros:** Leaves existing hardcoded light-mode color rules in place and overlays dark overrides.
*   **Cons:** Vuetify `<v-dialog>` teleports overlay content outside component subtree selectors, making descendant dark-mode overrides fragile and forcing duplicate maintenance of background rules.
*   **Reason for Rejection:** Replaced with Vuetify theme CSS variables (`--v-theme-surface`, `--v-theme-on-surface`) and tonal/surface component props that adapt automatically across Teleport boundaries.

### Alternative F: Keep `--export-on-exit mydir` Overwrite in `yarn dev` or Hand-Edit Binary `front/mydir`

*   **Pros:** Automatically persists ad-hoc manual UI edits during local dev without running an extra command.
*   **Cons:** Abrupt `Ctrl+C`, exited startup before import completes, or `yarn kill` overwrites `front/mydir` with empty state, and `front/mydir` is gitignored so fresh clones start unpopulated.
*   **Reason for Rejection:** Decoupling conditional read-only `--import=./mydir` (paired with explicit `emulators:export --force`) from an emulator-only idempotent seed script prevents abrupt dev exits from overwriting `./mydir` and repopulates deterministic dev fixtures on startup.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify/Delete

#### 1. `.github/workflows/firebase-hosting-pull-request.yml` (Modify)

*   **Type / Scope:** GitHub Actions CI/CD workflow configuration (`on: pull_request` and `on: workflow_dispatch`).
*   **Proposed Changes:**
    *   **Workflow Concurrency:** Set workflow-level `concurrency` with `group: ${{ (github.event_name == 'workflow_dispatch' || github.event.pull_request.head.repo.full_name == github.repository) && 'firebase-staging-pipeline' || format('fork-{0}', github.ref) }}` and `cancel-in-progress: false`.
    *   **Job 1 (`install`):** Checkout (`actions/checkout@v6`), Node 24 (`actions/setup-node@v6`), cache `front/node_modules`, `back/node_modules`, `e2e/node_modules` (`actions/cache@v5`), install dependencies with `CYPRESS_INSTALL_BINARY=0` (using `--ignore-scripts` in `front`).
    *   **Job 2 (`test`, `needs: install`, secret-free):** Restore `node_modules` cache; run `cd back && yarn lint && yarn typecheck && yarn build && yarn test` (`TZ: UTC`); run `yarn --cwd front nuxi prepare`, `lint`, `typecheck`, `test`, and emulator-config `generate` (`NUXT_PUBLIC_USE_EMULATORS: true`, public staging Firebase values, no `staging` secrets); run `yarn --cwd e2e typecheck`. Do not upload `back-lib` or `front-public` artifacts.
    *   **Job 3 (`deploy`, `needs: test`, `environment: staging`, `if: github.event_name == 'workflow_dispatch' || github.event.pull_request.head.repo.full_name == github.repository`):**
        *   Checkout, Node 24, restore `node_modules` cache.
        *   Run staging `front` `generate` (`NUXT_TELEMETRY_DISABLED: 1`, `NODE_ENV: production`, `ENVIRONMENT: staging`, `NUXT_PUBLIC_USE_EMULATORS: false`) with the 10 `staging` secrets: `FUNCTIONS_URL`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_MEASUREMENT_ID`, `FIREBASE_VAPID_KEY`, and `VITE_FIREBASE_APP_CHECK_SITE_KEY` (mapped from `FIREBASE_APP_CHECK_SITE_KEY`).
        *   Write `FIREBASE_SERVICE_ACCOUNT_MY_PILLS_STAGING_460b5` to `$RUNNER_TEMP/staging-sa.json` and run `cd back && yarn migrate:prod` with `GCLOUD_PROJECT: my-pills-staging-460b5` and `GOOGLE_APPLICATION_CREDENTIALS: ${{ runner.temp }}/staging-sa.json`.
        *   Write `GEMINI_API_KEY=${{ secrets.GEMINI_API_KEY }}` into `back/.env` and deploy via `w9jds/firebase-action@v15.10.1` (`args: deploy --only functions,hosting,firestore,storage --project my-pills-staging-460b5 --force`, `GCP_SA_KEY: ${{ secrets.FIREBASE_SERVICE_ACCOUNT_MY_PILLS_STAGING_460b5 }}`).
        *   Add an `if: always()` cleanup step removing both `"$RUNNER_TEMP/staging-sa.json"` and `back/.env`.
    *   **Job 4 (`e2e-test`, `needs: deploy`, `environment: staging`, same `if:` gate):**
        *   Checkout, Node 24, restore `node_modules` + `~/.cache/Cypress` caches.
        *   Run `cypress-io/github-action@v7` (`working-directory: e2e`, `browser: chrome`, `install-command: yarn --cwd e2e cypress install`, `summary-title: 'Chrome Staging E2E'`) with `CYPRESS_BASE_URL: https://my-pills-staging-460b5.web.app/`, `CYPRESS_FIREBASE_SERVICE_ACCOUNT`, `SERVICE_ACCOUNT`, and `CYPRESS_FIREBASE_APPCHECK_DEBUG_TOKEN`.
        *   Upload `e2e/cypress/screenshots` and `e2e/cypress/videos` via `actions/upload-artifact@v7` when `failure()`.
*   **Rationale:** Restores automatic staging deployment and Cypress verification on same-repo PRs with fork-PR secret isolation, zero workspace secret leaks, and independent `e2e-test` retry capability.

#### 2. `.github/workflows/firebase-hosting-staging.yml` (Delete)

*   **Type / Scope:** GitHub Actions workflow cleanup.
*   **Proposed Changes:** Delete `.github/workflows/firebase-hosting-staging.yml` once its deploy and Chrome staging E2E jobs move into `.github/workflows/firebase-hosting-pull-request.yml`.
*   **Rationale:** Removes duplicate workflow definitions now handled directly by `.github/workflows/firebase-hosting-pull-request.yml`.

#### 3. `back/src/infrastructure/adapters/external/external-api-error.ts` (Modify)

*   **Type / Scope:** Backend error type module.
*   **Proposed Changes:** Extend `ExternalApiErrorKind` with `'RATE_LIMITED'` and add optional `retryAfter?: string` to `ExternalApiErrorMeta`.
*   **Rationale:** Distinguishes Giygas `3 req/s` (`HTTP 429`) throttling from generic HTTP errors without adding speculative unused fields or retries.

#### 4. `back/src/infrastructure/adapters/external/giygas-api-adapter.ts` (Modify)

*   **Type / Scope:** Backend external HTTP adapter.
*   **Proposed Changes:**
    *   Update fetch URL to `https://medicaments-api.giygas.dev/v1/medicaments/${cisValue}`.
    *   Maintain an instance-level `private readonly seenWarnings = new Set<string>()`; inspect `response.headers.get('warning')` on responses (`200 OK` and non-2xx) and, when non-empty and unseen for this adapter instance, log `logger.warn('External medication API deprecation warning', { cis: cisValue, status: response.status, warning })`.
    *   On `HTTP 429`, throw `ExternalApiError('RATE_LIMITED', 'External medication API returned HTTP 429', { httpStatus: 429, cis: cisValue, durationMs: Date.now() - startMs, retryAfter: response.headers.get('retry-after') ?? undefined })` without retries. Keep `NOT_FOUND_IN_DB` on `404`, `HTTP_ERROR` on other non-2xx (`410`, `5xx`), `TIMEOUT` (5s `AbortSignal.timeout`), `SCHEMA_ERROR`, and `NETWORK_ERROR`.
*   **Rationale:** Migrates from the retired `410 Gone` `/medicament/id/{cis}` route while surfacing v1 warnings (deduplicated per cold-start instance) and `429` rate limits deterministically.

#### 5. `back/src/infrastructure/entry-points/medication/get-details/index.ts` (Modify)

*   **Type / Scope:** Cloud Function callable entry point.
*   **Proposed Changes:** Map `ExternalApiError` with `errorKind === 'RATE_LIMITED'` to `HttpsError('resource-exhausted', 'External medication service rate limited')`, keeping `'deadline-exceeded'` for `'TIMEOUT'` and `'unavailable'` for other `ExternalApiError` kinds.
*   **Rationale:** Exposes rate-limit exhaustion as `resource-exhausted` in Firebase callable telemetry while triggering manual-entry fallback in the UI.

#### 6. `back/src/types/medicationApi.ts` (Modify)

*   **Type / Scope:** Backend API response interfaces.
*   **Proposed Changes:** Update `APIPresentation` so `prix` is typed as `number | null`, matching `/v1/medicaments/{cis}` (`elementPharmaceutique`, `presentation[].cip13` numeric, `presentation[].prix: number | null`).
*   **Rationale:** Models nullable presentation prices ahead of the `2026-12-31` deprecation cutoff without adding unused fields.

#### 7. `back/src/types/medicationDto.ts` and `back/src/domain/entities/medication.ts` (Modify)

*   **Type / Scope:** Backend DTO and domain entity types.
*   **Proposed Changes:** Widen `MedicationDetailDto['presentations'][number]['price']` in `back/src/types/medicationDto.ts` and `MedicationDetails['presentations'][number]['price']` in `back/src/domain/entities/medication.ts` from `number` to `number | null`.
*   **Rationale:** Propagates nullable presentation prices from backend mapping to persistence and callable responses without falsifying missing prices as `0`.

#### 8. `back/src/utils/mapper.ts` (Modify)

*   **Type / Scope:** Backend response mapper utility.
*   **Proposed Changes:** In `toMedicationDto`, map each presentation's `price` to `p.prix` when `typeof p.prix === 'number' && Number.isFinite(p.prix)` and `null` otherwise (replacing the `0` fallback).
*   **Rationale:** Preserves `null` prices for `_` rendering in `InfoDialog.vue`.

#### 9. Backend External Lookup Unit & Live Tests (Modify / Verify)

*   **Target Files:**
    *   `back/src/infrastructure/adapters/external/giygas-api-adapter.spec.ts` (Modify)
    *   `back/src/infrastructure/entry-points/medication/get-details/index.spec.ts` (Modify)
    *   `back/src/application/usecases/medication/get-details/get-medication-details.spec.ts` (Modify)
    *   `back/src/utils/mapper.spec.ts` (Modify)
    *   `back/src/infrastructure/adapters/external/giygas-api-adapter.live.spec.ts` (Verify-only)
*   **Type / Scope:** Jest test suites.
*   **Proposed Changes:** Update all `undici.MockAgent` intercept paths in `giygas-api-adapter.spec.ts` to `/v1/medicaments/60234100`; add unit tests for `HTTP 429` (`RATE_LIMITED` + `retryAfter`), `HTTP 410` (`HTTP_ERROR`), deduplicated `warning` header logging (`logger.warn`), and `prix: null` payloads; assert `HttpsError('resource-exhausted')` mapping in `get-details/index.spec.ts`; update `get-medication-details.spec.ts` (updating both `prix: null` and non-numeric `prix: '1.15'` expectations from `0` to `null`) and `mapper.spec.ts`; execute `giygas-api-adapter.live.spec.ts` with `RUN_LIVE_API_TESTS=true` to verify `/v1/medicaments/60234100`.
*   **Rationale:** Prevents endpoint or nullable-price regressions offline and confirms the external `/v1/` contract on demand.

#### 10. `front/app/types/api.ts` and `front/app/components/molecules/medications/InfoDialog.vue` (Modify)

*   **Type / Scope:** Frontend TypeScript API contract and medication details dialog UI.
*   **Proposed Changes:** Widen `MedicationDetails['presentations'][number]['price']` in `front/app/types/api.ts` from `number` to `number | null`. In `InfoDialog.vue`, render `{{ mainPresentation.price != null ? `${mainPresentation.price} €` : '_' }}` inside the existing `v-if="mainPresentation"` summary block (`InfoDialog.vue` lines 101–124 already guard empty presentations).
*   **Rationale:** Keeps frontend strict typechecking (`vue-tsc`) aligned with backend DTOs and renders `_` when price is absent.

#### 11. `front/app/components/molecules/reminder/ReminderCreationDialog.vue` (Modify)

*   **Type / Scope:** Frontend UI dialog template and scoped SCSS.
*   **Proposed Changes:** Apply the following 1-to-1 replacements with zero `:global(.dark-mode)` rules and zero `surface-variant` / `bg-surface-variant` utilities:
    *   `.reminder-card`: `background: rgba(255, 255, 255, 0.9) !important;` -> `background: rgba(var(--v-theme-surface), 0.94) !important;`
    *   `.glass-mesh-bg`: `rgba(255, 255, 255, 0) 70%` -> `rgba(var(--v-theme-primary), 0) 70%`
    *   `.premium-input :deep(.v-field.v-field--focused)`: `background-color: white !important;` -> `background-color: rgb(var(--v-theme-surface)) !important;`
    *   `.bg-white-glass`: `background: rgba(255, 255, 255, 0.6) !important;` -> `background: rgba(var(--v-theme-on-surface), 0.04) !important;`
    *   `.dose-row:hover` and `.mobile-dose-row:active`: `background: white !important;` -> `background: rgba(var(--v-theme-on-surface), 0.08) !important;`
    *   `.bg-footer-glass`: `background: rgba(255, 255, 255, 0.4) !important;` -> `background: rgba(var(--v-theme-surface), 0.72) !important;`
    *   Mobile `<v-sheet>` handle: `color="grey-lighten-2 mx-auto"` / `class="rounded-pill mb-6 opacity-50"` -> `color="on-surface"` / `class="rounded-pill mb-6 mx-auto opacity-25"`
    *   Step 2 inactive `mode-card`: `:color="isLongTerm ? 'primary' : 'grey-lighten-4'"` -> `:color="isLongTerm ? 'primary' : undefined"` with `.mode-card:not(.active-mode)` styled as `background: rgba(var(--v-theme-on-surface), 0.05) !important;`, and inactive avatar `:color="isLongTerm ? 'white' : 'grey-darken-1'"` -> `:color="isLongTerm ? 'white' : 'secondary'"`
    *   Step 3 desktop dose avatar (`color="primary-lighten-5"`): `color="primary"` + `variant="tonal"` (keeping `text-primary` legibility)
    *   Step 3 desktop `.quantity-control`: `bg-grey-lighten-4` -> custom `.qty-pill` class (`background: rgba(var(--v-theme-on-surface), 0.06);`)
    *   Step 3 `.mobile-qty-control`: `bg-primary-lighten-5` -> `.qty-pill-primary` (`background: rgba(var(--v-theme-primary), 0.12);`)
    *   Step 3 Add Dose `<v-btn>`: `variant="flat" color="primary-lighten-5"` -> `variant="tonal" color="primary"`
    *   Step 1 Cancel `<v-btn>`: remove `color="grey-darken-1"`, keeping `variant="outlined"` and default theme foreground color (`--v-theme-on-surface`).
*   **Rationale:** Eliminates light-background/light-text clashes across Vuetify `<v-dialog>` Teleport portals in dark mode while preserving surface hierarchy in light mode.

#### 12. `back/scripts/seed-emulator.ts` (Create) and `back/package.json` (Modify)

*   **Type / Scope:** Local Firebase Emulator seed script and backend npm script config.
*   **Proposed Changes:**
    *   Create `back/scripts/seed-emulator.ts` (outside `back/src/` so `back/tsconfig.build.json` never compiles it into `back/lib/` Cloud Functions bundles):
        *   Assert both `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` are set and target `127.0.0.1` or `localhost`; log error and `process.exit(1)` otherwise.
        *   Initialize `firebase-admin/app` (`initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'my-pills-staging-460b5' })`, aligning with `.firebaserc` `default` / `singleProjectMode: true`), `getAuth()`, and `getFirestore()` directly (do not import `back/src/infrastructure/config/firebase.ts`, which constructs `GoogleGenAI`).
        *   List Auth Emulator users (`auth.listUsers()`), exclude the E2E account (`test-user-123` / `test.test@test.com`), and create deterministic dev user `uid: 'local-dev-user'` (`email: 'dev@mypills.local'`, `displayName: 'Local Dev User'`) if no non-E2E users remain.
        *   For each non-E2E user, create missing deterministic documents (`seedIfMissing` via `docRef.create(...)` ignoring `ALREADY_EXISTS`) so manual edits are preserved across restarts:
            *   `users/{uid}`: `{ uid, userId: uid, displayName, email, role: 'normal', lastUpdated: Timestamp.now() }`
            *   `medications` (`seed-med-valid-{uid}`, `seed-med-expired-{uid}`): `{ medicationId, uid, email, name, bareCode, expiryDate, expired, quantity, unitsPerBox, numberOfBoxes, image, details: { ..., presentations: [{ label, barcode13, refundRate, price: null }] }, createdAt, updatedAt }` with `+180d` / `-60d` expiry dates (`Date` / `Timestamp`).
            *   `reminders` (`seed-rem-pending-{uid}`, `seed-rem-done-{uid}`): `{ reminderId, userId: uid, medName, medicationId, sicknessName, quantity, scheduledTime: Timestamp.fromDate(...), status: 'pending' | 'done', createdAt: Timestamp.now() }` with `+1d` / `-1d` schedules.
    *   Add `"seed": "ts-node scripts/seed-emulator.ts"` to `back/package.json` with no `:-` host fallbacks, inheriting emulator host env vars from `firebase emulators:exec`.
*   **Rationale:** Keeps local baseline user, valid/expired medication, treatment, and reminder fixtures intact and repeatable across restarts without leaking seed scripts into deployed Cloud Functions or defeating standalone env safety guards.

#### 13. `front/package.json` (Modify) and `README.md` (Modify)

*   **Type / Scope:** Frontend dev/emulator scripts and repository documentation.
*   **Proposed Changes:**
    *   In `front/package.json`, replace `dev` (`yarn --cwd ../back build & ...`) with sequential build and conditional `./mydir` import without `--export-on-exit mydir`: `"dev": "yarn --cwd ../back build && sh -c 'IMPORT_OPT=\"\"; [ -d ./mydir ] && IMPORT_OPT=\"--import=./mydir\"; exec yarn firebase emulators:exec $IMPORT_OPT --ui --only firestore,auth,functions,storage \"yarn --cwd ../back migrate && yarn --cwd ../back seed && NODE_OPTIONS=--openssl-legacy-provider nuxi dev\"'"`.
    *   Add `"emulators:export": "firebase emulators:export --force ./mydir"` for explicit snapshots, and update the `kill` script to `"pids=$(lsof -t -i:8080 -i:3000 -i:6006 -i:4400 -i:4500 -i:9150 -i:9099 -i:5000 -i:5001 -i:4000 -i:9229 -i:9199); [ -n \"$pids\" ] && kill -9 $pids || true"`.
    *   Update `README.md` with the consolidated PR staging workflow, local `dev` / `seed` / `emulators:export --force` commands, and Auth Emulator `GoogleAuthProvider` (`signInWithPopup`) sign-in steps for local dev accounts (`dev@mypills.local` or existing imported account).
*   **Rationale:** Prevents concurrent `back` build races, fresh-clone `--import=./mydir` failures, `lsof` empty-port errors, and accidental empty overwrites on abrupt exits.

### Verification Plan

*   **Backend Build, Lint, Typecheck & Unit Tests:**
    *   `yarn --cwd back lint && yarn --cwd back typecheck && yarn --cwd back build && yarn --cwd back test` must exit `0`, confirming `back/lib/scripts` is absent and offline tests cover `/v1/medicaments/{cis}`, `429`, `410`, deduplicated `logger.warn`, `prix: null`, and `prix: '1.15'`.
*   **Backend Live API Check (Opt-In):**
    *   `yarn --cwd back test:live` must pass against `https://medicaments-api.giygas.dev/v1/medicaments/60234100` (`200 OK`).
*   **Frontend Lint, Typecheck, Unit Tests & Build:**
    *   `yarn --cwd front lint && yarn --cwd front typecheck && yarn --cwd front test && yarn --cwd front generate` must exit `0` (zero `vue-tsc` errors after widening `price` to `number | null`).
*   **Seed Safety Guard (Standalone Abort):**
    *   Run `yarn --cwd back seed` outside `firebase emulators:exec` (with `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` unset) and confirm non-zero abort.
*   **Local Emulator Startup, Seed Idempotency & Dark Mode UI Verification:**
    *   Run `yarn --cwd front dev` (testing both with missing `./mydir` and existing `./mydir`), verify via Firestore Emulator UI / REST that valid + expired medications, treatments (`sicknessName`), and reminders exist for the saved non-E2E user and survive abrupt `Ctrl+C` / `yarn kill` restarts; verify `ReminderCreationDialog.vue` contrast in Vuetify dark and light modes (desktop + mobile) and `_` rendering in `InfoDialog.vue` when `price` is `null`.
*   **CI Workflow Validation:**
    *   Run `ruby -ryaml -e "YAML.load_file('.github/workflows/firebase-hosting-pull-request.yml')"` (and `actionlint` if installed) and verify on PR push that `install` -> `test` -> serialized `deploy` -> Chrome `e2e-test` runs against `https://my-pills-staging-460b5.web.app/`.

--------------------------------------------------------------------------------

*Drafted with EGM*
