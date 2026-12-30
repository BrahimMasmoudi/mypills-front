# Notification Routing, Live Reminder Status, i18n Parity, Liquid (`ml`) Stock, and Medication Soft-Delete

* **Author:** BrahimMasmoudi
* **Status:** Proposed
* **Date:** 2026-12-02

---

## Overview

This design covers five targeted fixes and enhancements for `mypills-front` (`front/` and `back/`), delivered sequentially across five single-topic branches created from updated `main`:

1. **Notification Type Switch:** Separate medication reminders, low-stock alerts, and standard Firebase Console announcements in both background service worker and foreground toast handling.
2. **Live Reminder Status Updates:** Ensure confirming treatment completion updates the `/reminders` screen from `pending` to `done` immediately without a browser refresh.
3. **i18n Cleanup & Parity:** Repair missing, misplaced, hardcoded, and mismatched translation keys across English and French, backed by an automated locale parity check.
4. **Liquid (`ml`) Medication Support:** Detect liquid forms and bottle volumes from catalog metadata on the backend, allow manual `ml` entry when needed without breaking fast barcode creation for known volumes, and adapt stock buttons and low-stock thresholds to `ml`.
5. **Medication Soft-Delete & Unified Status:** Replace hard Firestore deletion and the separate `expired` boolean with a single `MedicationStatus` (`'valid' | 'expired' | 'disabled'`), preserving deleted records for audit while removing active pending reminders on soft-delete.

---

## The Problem

1. **Misrouted Push Notifications:** Every push notification without an explicit `low_stock` type falls back to medication reminder formatting (`Take 1x Medication`), attaches reminder actions or confirmation routing, and navigates clicks to `/reminders?action=confirm&reminderId=null`. Sending a standard announcement from the Firebase Console displays a broken medication reminder instead of the campaign message.
2. **Stale Reminder UI After Confirmation:** When a user confirms treatment completion via the card checkmark dialog, Firestore updates to `done`, yet the card or table row stays `pending` (and shows no completion toast) until the user manually refreshes the page.
3. **Broken & Asymmetric Translations:** Several components reference missing or misplaced keys (`dialogCreate.noResults`, root `back`/`next`, `prescriptions.noResults`, `reminders.general`, `user-menu.guest`, `landing.catchphrase`, and `scanDocumentDialog.documents` collisions), mobile and desktop medication creation fields contain hardcoded English strings, and `forms.*` keys use English names in `en.json` versus French names in `fr.json`.
4. **Solid-Only Quantity Assumptions:** Creating and managing medications assumes discrete pills per box. Bulk liquid medications (`ml`) default to `1` pill during barcode and catalog parsing, decrement by `1` per click instead of liquid-appropriate steps, allow negative values on backend decrement, and trigger low-stock alerts at `<= 3`, which fails for `60 ml`–`200 ml` bottles.
5. **Destructive Medication Deletion & Dual Expiry State:** Deleting a medication permanently removes its Firestore document, erasing audit history and leaving pending reminders or Cloud Tasks orphaned if not removed. At the same time, tracking expiration with `expired: boolean` separately from deletion status risks conflicting states once `status: 'disabled'` is introduced.

---

## Goals

* **Delivery Process:** Land each of the five topics sequentially on its own branch off updated `main` (`fix/sw-notification-switch` -> `fix/reminder-status-reactivity` -> `chore/i18n-cleanup` -> `feat/liquid-medication-ml` -> `feat/soft-delete-medications`), pushing and merging one before starting the next.

1. **Accurate Notification Dispatch & Click Routing:** Display standard Firebase Console notifications with only their title and body (opening `/medications` on click), route `low_stock` clicks to `/medications`, and reserve reminder templates and `/reminders?action=confirm` routing strictly for `type: 'reminder'`, in both background and foreground flows.
2. **Immediate Client-Side Status Sync:** Reflect `pending` -> `done` transitions in `/reminders` cards and table rows immediately upon confirmation, with a visible success toast and resilient backend task cancellation.
3. **English/French Locale Parity:** Fix all missing, misplaced, and mismatched i18n keys plus the audited hardcoded strings, unify `forms.*` keys around `VALID_FORMS`, and enforce structural parity between `en.json` and `fr.json` via an automated Vitest check.
4. **Unit-Aware Liquid (`ml`) Tracking:** Extract `ml` bottle volumes strictly from presentation labels (never from product names or dosage concentrations), preserve zero-prompt barcode creation when volume is parsed, prompt for volume when a scanned liquid lacks a parsed `ml` value, support `Pills` / `ml` selection on creation, clamp stock decrements at `0`, and apply edge-triggered unit-aware low-stock thresholds.
5. **Auditable Soft-Delete & Unified Status:** Replace `expired: boolean` with `MedicationStatus = 'valid' | 'expired' | 'disabled'` via a Fireway backfill migration, warn users and remove active pending reminders on soft-delete, keep deleted records out of active lists, AI advice, and duplicate checks, and leave `quantity: 0` medications active for restocking without auto-completing treatments.

---

## Non-Goals

* Adding a "Deleted Medications" tab, search view, or restore workflow in the UI during this cycle (soft-deleted records stay in Firestore for auditability and future UI work).
* Running a database migration on the `tunisian_meds` Firestore catalog collection to add a `unit` field (liquid detection runs dynamically on the backend from existing `details.form` and `details.presentations[0].label` fields during catalog searches).
* Supporting units other than `'pills'` and `'ml'` (such as `mg`, `g`, or `drops`).
* Building an automated push campaign console or rich notification template builder.
* Running the follow-up Fireway migration that deletes the legacy `expired` field from Firestore documents (deferred until after Branch 5 client and Cloud Functions rollout completes).

---

## Open Questions

None. All architectural, schema, and scope decisions are resolved.

---

## Critical User Journeys (CUJs)

### CUJ 1: Receiving a Standard Firebase Console Notification
* **Given:** A user has notifications enabled and receives a standard Firebase Console notification (`title` and `body`, no `reminder` type).
* **When:** The push arrives in the background (or foreground) and the user taps it.
* **Then:** Background display shows only the sent title and body with no reminder buttons (without duplicate display); foreground display shows an `info` toast; tapping the background notification opens `/medications`.

### CUJ 2: Confirming Treatment Completion in Reminders
* **Given:** A user has a `pending` treatment on `/reminders`.
* **When:** The user clicks the card checkmark button and confirms completion in the validation dialog.
* **Then:** The card/row status badge updates immediately to `Treatment completed` (`done`), the progress bar reaches `100%`, action buttons update, and a confirmation toast appears without refreshing the page.

### CUJ 3: Completing Medication & Reminder Flows in French
* **Given:** A user switches the app locale to French (`fr`).
* **When:** The user navigates through login, adds a medication on mobile or desktop, views pharmaceutical form chips, creates a reminder, and searches prescriptions.
* **Then:** Every button, label, empty-state message, and pharmaceutical form renders in French with zero raw i18n key paths or leftover English labels.

### CUJ 4: Adding and Tracking a Liquid Medication (`ml`)
* **Given:** A user scans a barcode or selects a liquid medication from the catalog whose presentation label includes a volume (such as `FL/60ML` or `150 ml`).
* **When:** The catalog returns a bulk liquid form and parsed volume.
* **Then:** The app selects `ml` automatically and adds `60 ml` or `150 ml` without extra clicks; if volume cannot be parsed, the creation dialog stays open and focuses the `ml` field so the user enters the volume before saving. Manual `+`/`-` buttons adjust by `5 ml` without going below `0`, and low-stock warnings trigger once when crossing `ml` thresholds instead of `<= 3`.

### CUJ 5: Soft-Deleting a Medication with Active Reminders
* **Given:** A user has a `valid` medication linked to `pending` reminders.
* **When:** The user selects Delete and confirms the warning indicating how many pending reminders will be removed.
* **Then:** Pending reminders and scheduled Cloud Tasks for that medication are removed, the medication transitions to `status: 'disabled'` with `deletedAt` in Firestore, historical `done`/`failed` reminders remain intact, and the medication no longer appears in the cabinet, AI Advisor context, or duplicate checks.

---

## Technical Plan (Architecture)

The five topics are structured as sequential single-purpose branches off updated `main` so shared locale schemas, reactive stores, and data contracts layer sequentially without merge conflicts.

```text
main
 └─► 1. fix/sw-notification-switch       (FCM type + sw.js + useNotifications.ts + useQueueToast)
      └─► 2. fix/reminder-status-reactivity  (useCurrentUser() binding + UpdateRemindersStatus guard)
           └─► 3. chore/i18n-cleanup          (en/fr parity + VALID_FORMS + Vitest gate)
                └─► 4. feat/liquid-medication-ml (unit: 'pills'|'ml', label parser, 5ml step, thresholds)
                     └─► 5. feat/soft-delete-medications (MedicationStatus, Fireway v10, cleanup)
```

### 1. Notification Routing Switch (`fix/sw-notification-switch`)

* **Backend Dispatch (`FirebaseFcmAdapter`):** Add `type: 'reminder'` to the `data` map in `sendMedicationReminder` (`back/src/infrastructure/adapters/messaging/firebase-fcm-adapter.ts`). Because `type` is attached at dispatch time rather than Cloud Task creation time, pre-existing scheduled tasks immediately emit `type: 'reminder'` once deployed. `sendLowStockNotification` already sends `type: 'low_stock'`.
* **Service Worker Background Handler (`front/server-worker/sw.js`):**
  * Remove the fallback `|| 'reminder'` in `onBackgroundMessage`.
  * Switch strictly on `payload.data?.type`:
    * `'reminder'` -> render localized medication reminder title/body with `data: payload.data`.
    * `'low_stock'` -> render localized low-stock warning title/body.
    * Any other payload: if `payload.notification` is present (standard Firebase Console broadcast), return without calling `showNotification` so the Firebase Messaging SDK displays the system notification once without duplication or custom action buttons. If a data-only custom payload arrives without `payload.notification`, guard on `payload.data?.title || payload.data?.body` and render `title` + `body` directly with no action buttons.
  * Remove `denylist: [/^\/reminders/]` from Workbox's `NavigationRoute` (`front/nuxt.config.ts` sets `ssr: false`, so the precached SPA shell must serve `/reminders?action=confirm...` on offline or cold-start clicks).
  * In `notificationclick`, extract payload fields via `const data = event.notification?.data?.FCM_MSG?.data || event.notification?.data || {}` (handling both SDK-displayed and manually displayed notifications). Route `data.type === 'reminder'` to `${urlBase}/reminders?action=confirm&reminderId=${data.reminderId}&t=${Date.now()}` when `data.reminderId` is present (falling back to `${urlBase}/reminders` if missing), and route `'low_stock'` or standard notifications to `${urlBase}/medications` (`urlBase` is `self.registration.scope.replace(/\/$/, '')`).
* **Foreground Toast Parity (`front/app/composables/useNotifications.ts`, `useQueueToast.ts`, `QueueToast.vue`):** Extend `QueueToastType` (`'success' | 'error' | 'canceled' | 'warning' | 'info'`) and `QueueToast.vue` styling. Inside `onMessage`, `'reminder'` keeps the interactive toast (`Taken`, `In 1 hour`, `Later...`), `'low_stock'` displays a `'warning'` toast with a `'View'` action button navigating to `/medications`, and standard console payloads display an `'info'` toast using `payload.notification?.title ?? payload.data?.title` and `body` with no action buttons.

```mermaid
flowchart LR
    FCM["Incoming FCM Message"] --> Type{"payload.data?.type"}
    Type -- "'reminder'" --> RemBg["SW: Reminder Notification -> /reminders?action=confirm"]
    Type -- "'reminder' (foreground)" --> RemFg["Toast: Taken / 1h / Later"]
    Type -- "'low_stock'" --> LowBg["SW / Warning Toast ('View') -> /medications"]
    Type -- "absent / other" --> Std["SW: SDK notification only (no duplicate) -> /medications"]
```

### 2. Reminder Live Status Reactivity (`fix/reminder-status-reactivity`)

* **Current Lifecycle & Store Binding (`front/app/store/reminder.ts`):** Today `useReminderStore` initializes via one-shot `getCurrentUser()` inside `initReminders()` (called un-awaited from `front/app/layouts/default.vue`, never from `front/app/pages/reminders/index.vue`), binding `useCollection(() => sourceQuery.value, { target: reminderSource })` and reading `computed(() => reminderSource.value.map(...))` without exposing `collectionData.error`. Replace this indirection with direct `useCollection` binding driven by reactive `useCurrentUser()` (matching `front/app/store/documents.ts`), dropping manual `initReminders()` calls (or retaining a thin no-op if external callers remain) so listeners attach automatically without missed auth transitions or duplicate subscriptions. Expose `isLoading = computed(() => collectionData.pending.value)` and `error = collectionData.error`.
* **UI Feedback & Key Stability (`front/app/pages/reminders/index.vue`, `DataTable.vue`):** Add `openToast('success', t('reminderDialog.toast.successUpdate'))` inside `finishTreatment` (the card/table completion handler) when `status === 'done'`, matching `handlePostponeActions` (the notification deep-link handler). Keep `:key="reminder.sicknessName"` on the `<v-col>` card wrapper (unique per group in `groupedReminders`), and key `DataTable.vue` `loadingStates` by `item.ids.join(',')` instead of `item.sicknessName` to avoid collisions on `'General'`.
* **Resilient Task Cancellation (`back/src/application/usecases/reminder/update-reminders-status.ts`):** Wrap each `this.taskScheduler.cancelNotificationTask(...)` call in its own `try/catch` inside `Promise.all` (logging `console.warn` on any Cloud Task lookup/deletion failure) so missing or already-executed tasks never reject the callable after Firestore has already committed `status: 'done'`.

### 3. i18n Cleanup & Parity (`chore/i18n-cleanup`)

* **Locale Normalization (`front/app/locales/en.json`, `front/app/locales/fr.json`):**
  * Add missing keys (`dialogCreate.noResults`, `prescriptions.noResults`, `reminders.general`, `user-menu.guest`, `scanDocumentDialog.pdfs`, `landing.catchphrase`, `landing.subtitle`, and missing `landing.features.{organize,bilingual,duplicate}` in `fr.json`), keeping `scanDocumentDialog.documents` (`"{n} document | {n} documents"`) intact for `FolderHeader.vue`'s count-chip `split(' ')[0]` parsing.
  * Move `back` and `next` to top-level keys (matching `ReminderCreationDialog.vue` callers), fix typos (`fr.json` Franglais `"Gérer and avoir your vos prescriptions scannées"`, `"traitement Échoué"`, `"medicament"`, `"Bienvenu"`, and English placeholders in `forms.{lozenge,capsule,tablet}`; `en.json` `"Single Dose | multiple Doses"` -> `"Multiple Doses"`), and replace hardcoded UI strings (`"Packages"`, `"Pills/Box"`, `"Scan Barcode"`, `"Total:"` in `CreateMedicationDialog.vue`; literal `'PDFs'` in `DocumentScannerDialog.vue`).
  * Standardize `forms.*` keys in both locales to match the 26 `VALID_FORMS` keys in `front/app/types/medication.ts` plus catalog forms (`sirop`, `solution`, `collutoire`, `collyre`) added to `VALID_FORMS` (removing obsolete English-only aliases once unused).
* **Automated Regression Guard:** Add a Vitest test (`front/tests/locales/i18n-parity.spec.ts`) asserting deep key equality between `en.json` and `fr.json` and verifying every `VALID_FORMS` entry exists under `forms.*` in both files.

### 4. Liquid (`ml`) Medication Support (`feat/liquid-medication-ml`)

* **Shared Type & Single Backend Metadata Parser:**
  * Extend `Medication` (`back/src/domain/entities/medication.ts` and `front/app/types/medication.ts`), `MedicationDetailDto` (`back/src/types/medicationDto.ts`), and `MedicationDetails` (`front/app/types/api.ts`) with optional `unit?: 'pills' | 'ml'` (legacy documents without `unit` default to `'pills'`).
  * Update `back/src/utils/mapper.ts` with a shared pure helper `parseMedicationPresentation(label?: unknown, form?: string): { unit: 'pills' | 'ml'; quantity: number }`:
    1. Match discrete containers first (`comprimé`, `gélule`, `sachet`, `dose`, `pastille`, `pilule`, `tablette`, `tablet`, `capsule`, `pill`, `ampoule`, `unidose`, `pipette`, `suppositoire`, `ovule`, `patch`) so `"10 ampoules de 10 ml"` stays `unit: 'pills'` (`10`).
    2. Otherwise check bulk liquid forms (`sirop`, `solution buvable`, `suspension buvable`, `élixir`, `gouttes buvables`, `émulsion buvable`, `liquide`) or volume-only presentation labels (`ml`/`cl`/`l`). Parse volume strictly from `presentations[0].label` (supporting `FL/60ML`, `flacon de 150 ml`, decimals converted/rounded to integer `ml`, `cl * 10`, `l * 1000`, and multi-bottle packs)—**never** from `name` or `ingredients[].dosage` (which hold concentration ratios like `240 MG/5ml`).
  * Reuse this same helper inside `FirestoreMedicationRepositoryAdapter.fetchTunisianMedications` (`tunisian_meds` is the Firestore Tunisian medication catalog accessed exclusively through the backend `searchTunisianMeds` callable) whenever stored `details.unit` is absent, avoiding any duplicated frontend regex parser.
* **Scan-and-Add & Manual Flows (`CreateMedicationDialog.vue`, `UpdateUnitsDialog.vue`):**
  * When barcode scan returns `unit === 'ml'` and `quantity > 1`, auto-select `ml`, set `unitsPerBox = quantity`, `numberOfBoxes = 1`, and proceed straight through duplicate check / creation. Prevent `findDuplicateMedication` / duplicate confirmation from incrementing an existing `'pills'` document with a scanned `'ml'` quantity (or vice versa).
  * When a scanned liquid lacks a parseable volume (`quantity === 1` fallback), keep `CreateMedicationDialog` open with `ml` selected and focus the `ml / Bottle` field.
  * Provide a `Pills` / `ml` segmented toggle in manual creation (`CreateMedicationDialog.vue` only). Keep `unit` immutable after creation in `UpdateUnitsDialog.vue` so existing reminder doses do not shift meaning, updating `UpdateUnitsDialog.vue` labels (`ml / Bottle` vs `Pills / Box`) based on `medication.unit`.
* **Stock Adjustments, Floor at `0`, Edge-Triggered Low-Stock, & Reminder `unit`:**
  * On `Pill.vue` and `Table.vue`, quick `+` invokes `incrementPills(med, step)` and quick `-` invokes `decrementPills(med, Math.min(step, med.quantity))` where `step = med.unit === 'ml' ? 5 : 1`, disabling `-` only when `quantity <= 0`. Keep full-bottle add/remove in `PillMenu.vue` using bottle-aware i18n keys.
  * Validate `Number.isFinite(amount) && amount > 0` in `decrement` and `increment` entry points. Replace `FieldValue.increment(-amount)` in `FirestoreMedicationRepositoryAdapter.decrement` with a Firestore transaction returning `{ previousQuantity, newQuantity }` where `newQuantity = Math.max(0, previousQuantity - amount)`.
  * In `UpdateRemindersStatus`, evaluate a unit-aware threshold (`3` for `'pills'`, `Math.max(15, quantityToDecrement * 2, Math.round((medication.unitsPerBox || 100) * 0.15))` for `'ml'`) and emit `lowStockItems` / `sendLowStockNotification` only on downward crossings (`previousQuantity > threshold && newQuantity <= threshold`). Propagate `unit` into `LowStockInfo`, `sendLowStockNotification`, `sw.js`, `useNotifications.ts`, `Reminder` (`create-reminder.ts`, `update-reminder.ts`), `ConfirmationDialog.vue`, `Card.vue`, `DataTable.vue`, and `InfoDialog.vue`.

```mermaid
flowchart TD
    Label["presentations[0].label + details.form"] --> Discrete{"Matches discrete container?"}
    Discrete -- "Yes" --> Pills["unit = 'pills', qty = container count"]
    Discrete -- "No" --> Liquid{"Liquid form or ml/cl/l in label?"}
    Liquid -- "No" --> Pills
    Liquid -- "Yes" --> Vol{"Parsed volume > 1 ml?"}
    Vol -- "Yes (e.g. FL/60ML)" --> AutoMl["unit = 'ml', qty = 60 -> Auto-add"]
    Vol -- "No (fallback = 1)" --> ManualMl["Keep CreateMedicationDialog open and focus ml input"]
```

### 5. Soft-Delete & Unified `MedicationStatus` (`feat/soft-delete-medications`)

* **Single `MedicationStatus` Type, Server Defaults, & Fireway Migration:**
  * Define `MedicationStatus = 'valid' | 'expired' | 'disabled'` across `back/` and `front/`, replacing `expired: boolean` on `Medication`, `CreateMedication`, `SetExpiredStatus`, `Tabs.vue`, `Pill.vue`, `Table.vue`, `Organisms/Pills.vue`, `useMedicationsStore`, `reminders/index.vue`, `default.vue`, `GoogleAiAdvisorAdapter` (which retains expired-medication warnings via `expired: m.status === 'expired'`), and `back/scripts/seed-emulator.ts`. Store `deletedAt` consistently as `Date | Timestamp` (handled by `ensureDate` on the frontend).
  * **Rollout Skew & Mutation Protection:** In `CreateMedication` / `FirestoreMedicationRepositoryAdapter.create`, enforce `status: medication.status ?? ((medication as { expired?: boolean }).expired ? 'expired' : 'valid')` server-side so in-flight Branch 4 writes cannot omit `status`. Reject `increment`, `decrement`, `update`, and `setExpiredStatus` mutations if `status === 'disabled'` (`setExpiredStatus` transitions only `status === 'valid'` -> `'expired'`).
  * **Fireway Migration (`back/migrations/v10__add_status_to_medications.ts`):** Fireway is the repo's timestamped migration runner (`yarn --cwd back migrate` / `migrate:prod`). `v10` chunks updates at `<= 500` using `BigBatch` to backfill `status: data.expired ? 'expired' : 'valid'` and `updatedAt` without overwriting existing `status` values and without deleting `expired` yet (preventing cached-client breakage during rollout). Re-running `v10` is idempotent if any skew document was written mid-deploy.
* **Firestore Indexes & Active Filtering (`firestore.indexes.json`):**
  * Update `firestore.indexes.json` to remove the unused `(uid, expired)` index and add `(email ASC, status ASC, createdAt DESC)` (for `useMedicationsStore`), `(uid ASC, status ASC)` (for `FirestoreMedicationRepositoryAdapter.list`), and `(userId ASC, medicationId ASC, status ASC)` on `reminders` (for `findPendingIdsByMedication`). Deploy indexes before Branch 5 functions and client roll out.
  * Because `medications.value` filters `status in ['valid', 'expired']`, `findDuplicateMedication` ignores `'disabled'` records—so re-adding a previously deleted medication creates a new `'valid'` record while keeping the `'disabled'` document untouched for audit history.
* **Pre-Delete Warning, Chunked Backend Cleanup (`DeleteMedication`), & `EditDialog.vue` Root Fix:**
  * On the frontend (`PillMenu.vue`, `Table.vue`), rely on `useReminderStore` (already bound via `useCurrentUser()`) to check `status === 'pending'` entries matching `medicationId`. If found, warn in `ValidationWithWarningDialog` with the count and treatment names before confirming.
  * On the backend (`DeleteMedication`), inject `ReminderRepository`:
    1. Verify ownership via `medicationRepo.get(medication.medicationId, auth)` and exit early if already `'disabled'`.
    2. Query `findPendingIdsByMedication(auth.uid, medication.medicationId)` and delete those `pending` reminders first via `reminderRepo.delete(pendingIds)` (which cancels Cloud Tasks via `Promise.allSettled` and chunks Firestore batch writes at `<= 500`), preserving `done`/`failed` history. If this step fails, the medication remains `'valid'` and the user can retry.
    3. Soft-delete the medication (`status: 'disabled'`, `deletedAt: new Date()`, `updatedAt: new Date()`).
  * In `EditDialog.vue` (`reminders/index.vue`), pass `medicationId` on `ReminderGroup.medications`, match by `medicationId` instead of `name`, fall back to `null` when absent from `validMedications`, and require `!!med.medication?.medicationId` in `isFormInvalid` so `done` reminders linked to expired or disabled medications prompt selecting an active medication instead of submitting `medicationId: undefined`.
* **Stock Hitting `0` Without Auto-Delete:**
  * When `UpdateRemindersStatus` decrements stock to `0`, keep the medication `'valid'` at `quantity: 0` so the user can restock later; existing edge-triggered `lowStockItems` alerts (Branch 4) and `/reminders` treatment completion/delete actions cover user control with no extra prompt or backend endpoint.

```mermaid
stateDiagram-v2
    [*] --> valid: Create (default status)
    valid --> expired: Expiry date passed (setExpiredStatus)
    valid --> disabled: User soft-deletes (pending reminders removed first)
    expired --> disabled: User soft-deletes (pending reminders removed first)
    disabled --> [*]
```

---

## Alternatives Considered

### Alternative A: Single Branch with Five Separate Commits
* **Pros:** Avoids creating, reviewing, and merging five sequential branches off `main`, and eliminates cross-branch rebasing on shared locale or store files.
* **Cons:** Couples three small bugfixes (`sw.js`, reminder reactivity, i18n parity) to larger schema and UX changes (`ml` quantities, Fireway migration, soft-delete). Any rework or regression in Branch 4 or Branch 5 blocks shipping the three urgent fixes, and reverting one feature independently becomes harder.
* **Reason for Rejection:** Isolating each topic on its own sequential branch from updated `main` allows each fix to be verified, pushed, and merged independently.

### Alternative B: In-Memory Filtering Without Fireway Backfill Migration
* **Pros:** Requires no Firestore migration script before deploy and avoids missing legacy documents that lack a `status` field.
* **Cons:** Prevents Firestore queries (`where('status', 'in', ['valid', 'expired'])`) from filtering out `'disabled'` records server-side, forcing every client and backend listener to download disabled audit records indefinitely.
* **Reason for Rejection:** CI already automates Fireway migrations before deploy, so backfilling `status` on existing documents allows server-side filtering without post-query filtering while preserving `'disabled'` records for audit.

### Alternative C: Keeping `expired: boolean` Alongside `status: 'active' | 'disabled'` (or Separate `deleted_medications` Collection)
* **Pros:** Leaves existing `m.expired` checks untouched across frontend components, `GoogleAiAdvisorAdapter`, and `setExpiredStatus`, and (with a separate collection) avoids tri-state indexes and deploy-skew guards.
* **Cons:** Keeping two separate state flags (`expired` and `status`) risks drift, while moving deleted documents into a separate collection splits medication audit data across two collections when future UI features look up deleted history.
* **Reason for Rejection:** Replacing `expired: boolean` with a single `MedicationStatus` (`'valid' | 'expired' | 'disabled'`) eliminates dual-source-of-truth drift while retaining audit records in `medications` (mitigating deploy skew with server-side `status` defaults).

### Alternative D: Re-Enabling `'disabled'` Records in `findDuplicateMedication`
* **Pros:** Reuses an existing Firestore document ID if the user scans a medication they had previously deleted.
* **Cons:** Mutating a `'disabled'` record back to `'valid'` (and overwriting its `expiryDate` and `deletedAt`) erases the deletion audit trail, and requires tracking `deletedAt` history separately if audit logs matter.
* **Reason for Rejection:** Ignoring `'disabled'` entries in `findDuplicateMedication` creates a new `'valid'` record on re-add while keeping the deleted record intact for audit history.

### Alternative E: `1 ml` Increment Step for Liquids
* **Pros:** Matches the existing `amount = 1` argument emitted by `Pill.vue` and `Table.vue` with zero unit branching in button handlers.
* **Cons:** Stepping through a `150 ml` or `200 ml` syrup bottle `1 ml` at a time requires dozens of taps for typical oral doses (`5 ml` or `10 ml`).
* **Reason for Rejection:** Using a `5 ml` quick-step on `+`/`-` buttons (paired with full-bottle add/remove in `PillMenu.vue` and exact dose inputs in reminders) aligns with standard dosing spoons and syringes while reducing tap friction.

### Alternative F: Auto-Completing Treatments When Stock Reaches `0`
* **Pros:** Automatically closes pending reminders without asking the user when the last pill or milliliter is consumed.
* **Cons:** Users often buy a refill box to finish a multi-day treatment; auto-marking a treatment `done` when the current box hits `0` silently stops reminders mid-course.
* **Reason for Rejection:** Keeping the medication active at `quantity: 0` relies on existing `lowStockItems` alerts and `/reminders` finish/delete actions without adding speculative prompt state or extra endpoints.

### Alternative G: Client-Side Cleanup of Pending Reminders After Soft-Delete
* **Pros:** Keeps `DeleteMedication` (`back/`) focused strictly on `MedicationRepository` without injecting `ReminderRepository`.
* **Cons:** If the browser closes, loses connectivity, or fails after `deleteMedication` succeeds, pending reminders and Cloud Tasks remain active and fire notifications for a disabled medication.
* **Reason for Rejection:** Performing pending-reminder deletion before setting `status: 'disabled'` inside `DeleteMedication` guarantees best-effort, retryable server-side cleanup independent of client connectivity.

### Alternative H: Server-Localized Notification Payloads vs. Client/SW Type Routing (Topic 1)
* **Pros:** Formatting reminder strings on the backend eliminates `dictionary` translation logic inside `sw.js`.
* **Cons:** Requires storing each user's active locale on their Firestore user/token document and keeping backend templates synced whenever frontend copy changes; still leaves Firebase Console broadcasts misrouted unless `type` is checked.
* **Reason for Rejection:** Switching explicitly on `payload.data?.type` in `sw.js` and `useNotifications.ts` uses the user's live browser/app language with no user-schema changes.

### Alternative I: Manual Refetch / Optimistic Mutation vs. Reactive `useCollection` (Topic 2)
* **Pros:** Manually mutating Pinia state or re-running `initReminders` after `updateRemindersStatus` avoids touching VueFire bindings.
* **Cons:** Masks the underlying broken Firestore listener, fails to reflect updates triggered from background notifications or other devices, and diverges from `useDocumentsStore`.
* **Reason for Rejection:** Binding `useCollection` directly to `useCurrentUser()` (matching `useDocumentsStore`) restores live multi-source sync.

### Alternative J: Build-Time ESLint Locale Plugin vs. Vitest Parity Test (Topic 3)
* **Pros:** An ESLint rule can flag missing keys directly inside editors.
* **Cons:** Requires configuring custom AST/Vue template rules and extra plugin dependencies for a single-repo dictionary pair.
* **Reason for Rejection:** A lightweight Vitest recursive parity + `VALID_FORMS` coverage test runs in milliseconds inside existing `yarn --cwd front test` CI checks with zero extra dependencies.

---

## Risks & Mitigations

* **Missing Firestore Composite Indexes at Runtime (Branch 5):** Adding `where('status', 'in', ['valid', 'expired'])` and `findPendingIdsByMedication` without updated indexes causes `FAILED_PRECONDITION` errors. **Mitigation:** Update `firestore.indexes.json` (`(email, status, createdAt)`, `(uid, status)` on `medications`; `(userId, medicationId, status)` on `reminders`) and deploy indexes before deploying Branch 5 functions/client.
* **Deploy-Window Skew During Fireway `v10` Rollout (Branch 5):** In-flight Branch 4 clients active between `migrate:prod` and `firebase deploy` write documents without `status`. **Mitigation:** Default `status` server-side in `CreateMedication` / `FirestoreMedicationRepositoryAdapter.create`, keep `expired` field untouched during `v10`, and re-run idempotent `v10` after rollout if needed.
* **Firestore 500-Write Batch Limit & Partial Cleanup in `DeleteMedication` (Branch 5):** Accounts with > 500 pending reminders on one medication hit batch write ceilings, and marking `'disabled'` first leaves un-deletable orphans. **Mitigation:** Chunk `FirestoreReminderRepositoryAdapter.delete` batches at `<= 500` and delete pending reminders **before** marking `status: 'disabled'` so retries stay safe.
* **Workbox `NavigationRoute` `denylist` Breaking Offline `/reminders` Clicks (Branch 1):** Under `ssr: false`, excluding `/reminders` from `NavigationRoute` breaks offline cold-start deep links. **Mitigation:** Remove `denylist: [/^\/reminders/]` from `sw.js` and extract SDK `FCM_MSG.data` safely.
* **Parser False Positives on Concentrations vs. Volumes (Branch 4):** Regexes reading `name` or `dosage` misread `240 MG/5ml` as `5 ml`. **Mitigation:** Parse volume strictly from `presentations[0].label` after discrete-container tokens (`ampoule`, `unidose`, etc.) and unit-test Tunisian + French edge cases.
* **Unconfirmed `/reminders` Reactivity Hypothesis (Branch 2):** If `{ target }` drops updates, direct `useCurrentUser()` binding fixes it; if stale initialization order or missing Cloud Task throws were responsible, idempotent `useCurrentUser()` binding plus `try/catch` around `cancelNotificationTask` covers those too. **Mitigation:** Verify against the local Firebase emulator before merging Branch 2.
* **Pre-Existing Tenant Security Boundary:** `firestore.rules` currently allows any authenticated user (`request.auth.uid != null`). **Mitigation:** Backend Cloud Functions (`getSecureDocRef`, `auth.uid` filters) enforce ownership on all writes/deletes; hardening `firestore.rules` per-user client read rules remains separate security work outside this design.

---

## Non-Functional Requirements

* **Rollout & Compatibility:** Deploy `firestore.indexes.json` and Fireway `v10` backfill before deploying Branch 5 functions/client; retain `expired` field until post-deploy cleanup. Verify Branch 1 `sw.js` activates automatically under `registerType: 'autoUpdate'` without manual cache eviction.
* **Security & Ownership:** `DeleteMedication` verifies `uid === auth.uid` via `getSecureDocRef`, rejects mutations on `'disabled'` documents, and scopes pending-reminder cleanup strictly to `(auth.uid, medicationId)`.
* **Testing & Observability:** Log Cloud Task cancellation warnings in `UpdateRemindersStatus` without masking Firestore success; enforce `en.json`/`fr.json` parity in Vitest.

---

## Detailed Implementation Plan

Implement the five branches sequentially from updated `main`, completing implementation, verification, and merge for each branch before starting the next.

### Target Files to Create/Modify

#### Branch 1: `fix/sw-notification-switch`

1. **`back/src/infrastructure/adapters/messaging/firebase-fcm-adapter.ts`** & **`back/src/infrastructure/adapters/messaging/firebase-fcm-adapter.spec.ts`** (Modify / Create)
   * **Type / Scope:** Backend Messaging Adapter & Unit Test
   * **Proposed Changes:** Add `type: 'reminder'` to the `data` payload of `sendMedicationReminder`. Keep `type: 'low_stock'` on `sendLowStockNotification`. Add unit tests verifying `type: 'reminder'` and `type: 'low_stock'` payloads.
2. **`front/server-worker/sw.js`** (Modify)
   * **Type / Scope:** PWA Service Worker
   * **Proposed Changes:** Remove `denylist: [/^\/reminders/]` from Workbox `NavigationRoute` so offline cold-start clicks resolve via the precached SPA shell. Remove the `|| 'reminder'` fallback in `onBackgroundMessage`. Branch strictly on `payload.data?.type`: render localized reminder title/body for `'reminder'`, localized low-stock title/body for `'low_stock'`, skip calling `showNotification` when `payload.notification` is already set (avoiding duplicate display for standard Firebase Console notifications), and for data-only broadcasts guard on `payload.data?.title || payload.data?.body` before calling `showNotification` with no buttons and `{ type: 'broadcast' }`. In `notificationclick`, read `const data = event.notification?.data?.FCM_MSG?.data || event.notification?.data || {}`, route `data.type === 'reminder'` to `${urlBase}/reminders?action=confirm&reminderId=${data.reminderId}&t=${Date.now()}` (or `${urlBase}/reminders` if `reminderId` is absent), and route `'low_stock'` or standard notifications to `${urlBase}/medications`.
3. **`front/app/composables/useQueueToast.ts`** & **`front/app/components/molecules/QueuedToast/QueueToast.vue`** (Modify)
   * **Type / Scope:** Toast State & Component
   * **Proposed Changes:** Extend `QueueToastType` to `'success' | 'error' | 'canceled' | 'warning' | 'info'` and add corresponding `'warning'` / `'info'` styling and icons in `QueueToast.vue`.
4. **`front/app/composables/useNotifications.ts`** & **`front/tests/composables/useNotifications.spec.ts`** (Modify / Create)
   * **Type / Scope:** Frontend Notification Composable & Unit Test
   * **Proposed Changes:** Switch `onMessage` on `payload.data?.type`: keep the interactive `'success'` toast (`Taken`, `In 1 hour`, `Later...`) strictly for `'reminder'`, show a `'warning'` toast with a `'View'` action button calling `navigateTo('/medications')` for `'low_stock'`, and show an `'info'` toast using `payload.notification?.title ?? payload.data?.title` and `body` (no actions) for standard Firebase Console messages. Add unit tests covering all three branches.

#### Branch 2: `fix/reminder-status-reactivity`

5. **`front/app/store/reminder.ts`** & **`front/tests/store/reminder.spec.ts`** (Modify / Create)
   * **Type / Scope:** Pinia / VueFire Store & Unit Test
   * **Proposed Changes:** Replace `reminderSource` + `{ target: reminderSource }` indirection with direct `useCollection` reactive binding tied to `useCurrentUser()` (matching `front/app/store/documents.ts`), derive mapped `reminders` from the live collection ref, expose `isLoading = computed(() => collectionData.pending.value)` and `error = collectionData.error`, and remove imperative `initReminders()` setup (leaving a no-op only if `default.vue` still references it, or removing the `default.vue` call). Add unit tests verifying reactive `pending` -> `done` updates.
6. **`front/app/pages/reminders/index.vue`**, **`front/app/layouts/default.vue`**, & **`front/app/components/molecules/reminder/DataTable.vue`** (Modify)
   * **Type / Scope:** Reminders Page, Layout & Table Component
   * **Proposed Changes:** Remove the un-awaited `reminderStore.initReminders()` call in `default.vue` (now driven reactively by `useCurrentUser()`), add `openToast('success', t('reminderDialog.toast.successUpdate'))` inside `finishTreatment` when `status === 'done'`, keep `:key="reminder.sicknessName"` on `<v-col>`, and key `DataTable.vue` `loadingStates` by `item.ids.join(',')` instead of `item.sicknessName`.
7. **`back/src/application/usecases/reminder/update-reminders-status.ts`** & **`back/src/application/usecases/reminder/update-reminders-status.spec.ts`** (Modify)
   * **Type / Scope:** Backend Use Case & Unit Test
   * **Proposed Changes:** Wrap each `taskScheduler.cancelNotificationTask` call inside its own `try/catch` (logging `console.warn` on any thrown error) so a missing or expired Cloud Task never fails the callable after Firestore has committed `status: 'done'`; add unit test coverage verifying `status: 'done'` completes and decrements stock when `cancelNotificationTask` throws.

#### Branch 3: `chore/i18n-cleanup`

8. **`front/app/locales/en.json`** & **`front/app/locales/fr.json`** (Modify)
   * **Type / Scope:** Locale Dictionaries
   * **Proposed Changes:** Add missing keys (`dialogCreate.noResults`, `dialogCreate.total`, `prescriptions.noResults`, `reminders.general`, `user-menu.guest`, `scanDocumentDialog.pdfs` keeping `scanDocumentDialog.documents` as `"{n} document | {n} documents"` for `FolderHeader.vue`, `landing.catchphrase` in `en.json`, `landing.subtitle` in `fr.json`, and `landing.features.{organize,bilingual,duplicate}` in `fr.json`); move `back` and `next` to top-level keys (removing duplicates from `reminderDialog`); fix typos (`fr.json`: `"Gérer and avoir your vos prescriptions scannées"` -> `"Gérez et consultez vos ordonnances scannées"`, `"traitement Échoué"` -> `"Traitement échoué"`, `"medicament"` -> `"médicament"`, `"Bienvenu"` -> `"Bienvenue"`, and French values for `forms.{lozenge,capsule,tablet}`; `en.json`: `"Single Dose | multiple Doses"` -> `"Single Dose | Multiple Doses"`); standardize `forms.*` keys in both files to match the 30 `VALID_FORMS` keys (`comprimé`, `gélule`, `sachet`, `dose`, `pastille`, `pilule`, `ampoule`, `suspension`, `unidose`, `aérosol`, `spray`, `patch`, `crème`, `pommade`, `gel`, `liquide`, `suppositoire`, `ovule`, `gouttes`, `inhalateur`, `autoinjecteur`, `seringue`, `compresse`, `pansement`, `bande`, `coton`, `sirop`, `solution`, `collutoire`, `collyre`), removing obsolete unreferenced English-keyed duplicates (`aerosol`, `suppository`, `cream`, `ointment`, `liquid`, `drops`, `inhaler`, `mouthwash`, `eye_drops`, `ear_drops`, `nasal_spray`).
9. **`front/app/types/medication.ts`** (Modify)
   * **Type / Scope:** Medication Form Constants
   * **Proposed Changes:** Add `'sirop' | 'solution' | 'collutoire' | 'collyre'` to `MedicationForm` and `VALID_FORMS` so `Pill.vue` translates those catalog forms identically to `Table.vue` and `InfoDialog.vue`.
10. **`front/app/components/molecules/medications/CreateMedicationDialog.vue`** & **`front/app/components/molecules/DocumentScannerDialog.vue`** (Modify)
    * **Type / Scope:** Vue Dialog Components
    * **Proposed Changes:** Replace hardcoded mobile `label="Packages"` -> `t('dialogCreate.packages')`, `label="Pills/Box"` -> `t('dialogCreate.pillsPerBox')`, desktop & mobile `text="Scan Barcode"` -> `t('scanner.title')`, and `"Total:"` -> `t('dialogCreate.total')` in `CreateMedicationDialog.vue`; replace literal `'PDFs'` in `DocumentScannerDialog.vue` with `t('scanDocumentDialog.pdfs')`. (`ReminderCreationDialog.vue` already calls root `t('back')` / `t('next')` and requires no edit.)
11. **`front/tests/locales/i18n-parity.spec.ts`** (Create)
    * **Type / Scope:** Vitest Unit Test
    * **Proposed Changes:** Recursively assert identical key trees between `en.json` and `fr.json` and verify every key in `VALID_FORMS` (`front/app/types/medication.ts`) exists under `forms.*` in both locales.

#### Branch 4: `feat/liquid-medication-ml`

12. **`back/src/domain/entities/medication.ts`**, **`back/src/types/medicationDto.ts`**, **`front/app/types/medication.ts`**, **`front/app/types/api.ts`**, **`back/src/domain/entities/reminder.ts`**, & **`front/app/types/reminder.ts`** (Modify)
    * **Type / Scope:** Shared Domain & DTO Types
    * **Proposed Changes:** Add `MedicationUnit = 'pills' | 'ml'` and optional `unit?: MedicationUnit` to `Medication`, `MedicationDetailDto`, `MedicationDetails` (`front/app/types/api.ts`), and `Reminder` / `ScheduleRequestDto` / `UpdateReminderRequestDto` (defaulting omitted `unit` to `'pills'`).
13. **`back/src/utils/mapper.ts`**, **`back/src/utils/mapper.spec.ts`**, **`back/src/infrastructure/adapters/persistence/firestore-medication-repository-adapter.ts`**, & **`back/src/application/usecases/medication/fetch-tunisian-medication/fetch-tunisian-medication.spec.ts`** (Modify)
    * **Type / Scope:** Shared Backend Catalog Mapper & Tests
    * **Proposed Changes:** Implement `parseMedicationPresentation(label, form)` in `mapper.ts`: evaluate discrete containers (`comprimé`, `gélule`, `sachet`, `dose`, `pastille`, `pilule`, `tablette`, `tablet`, `capsule`, `pill`, `ampoule`, `unidose`, `pipette`, `suppositoire`, `ovule`, `patch`) first -> `'pills'`; otherwise evaluate bulk liquid forms (`sirop`, `solution buvable`, `suspension buvable`, `élixir`, `gouttes buvables`, `émulsion buvable`, `liquide`) or presentation label volume (`/(?:(\d+)\s*(?:flacon|bouteille)s?\s*(?:de)?\s*)?(\d+(?:[.,]\d+)?)\s*(ml|cl|l)\b/i` and `FL\/(\d+)\s*ML`), parsing strictly from `presentations[0].label` (never `name` or `ingredients[].dosage`), converting `cl`×10 and `l`×1000 and rounding to integer `ml`, multiplying multi-bottle packs, and returning `{ unit, quantity }`. Reuse this helper inside `FirestoreMedicationRepositoryAdapter.fetchTunisianMedications` when `details.unit` is absent. Add unit tests for `10 ampoules de 10 ml`, `FL/60ML`, and `BALKATRIN 240 MG/5ml`.
14. **`back/src/infrastructure/entry-points/medication/decrement/index.ts`**, **`back/src/infrastructure/entry-points/medication/increment/index.ts`**, **`back/src/domain/repositories/medication/medication-repository.ts`**, **`back/src/infrastructure/adapters/persistence/firestore-medication-repository-adapter.ts`**, **`back/src/infrastructure/adapters/persistence/firestore-medication-repository-adapter.spec.ts`**, & **`back/src/domain/repositories/medication/medication-repository.spec.ts`** (Modify)
    * **Type / Scope:** Entry-Point Validation, Persistence Adapter & Tests
    * **Proposed Changes:** Validate `Number.isFinite(amount) && amount > 0` in `decrement` and `increment` entry points; update `decrement` to execute a Firestore transaction returning `{ previousQuantity: number; newQuantity: number }` with `newQuantity = Math.max(0, previousQuantity - amount)`, and add tests verifying `0`-clamping and non-positive rejection.
15. **`back/src/application/ports/input/reminder/update-reminders-status-use-case.ts`**, **`back/src/application/usecases/reminder/update-reminders-status.ts`**, **`back/src/application/usecases/reminder/update-reminders-status.spec.ts`**, **`back/src/application/usecases/reminder/create-reminder.ts`**, **`back/src/application/usecases/reminder/update-reminder.ts`**, **`back/src/domain/gateway/scheduler/notification-gateway.ts`**, **`back/src/infrastructure/adapters/messaging/firebase-fcm-adapter.ts`**, **`front/server-worker/sw.js`**, **`front/app/store/reminder.ts`**, & **`front/app/composables/useNotifications.ts`** (Modify)
    * **Type / Scope:** Reminder `unit` Persistence, Edge-Triggered Low-Stock & Notifications
    * **Proposed Changes:** Copy `unit` onto saved `Reminder` documents in `create-reminder.ts` and `update-reminder.ts`; in `UpdateRemindersStatus`, compute threshold (`3` for `'pills'`, `Math.max(15, quantityToDecrement * 2, Math.round((medication.unitsPerBox || 100) * 0.15))` for `'ml'`) and emit `lowStockItems` / `sendLowStockNotification` only on downward crossing (`previousQuantity > threshold && newQuantity <= threshold`); propagate `unit` through `LowStockInfo`, `sendLowStockNotification` `data`, `sw.js`, `store/reminder.ts`, and `useNotifications.ts`.
16. **`front/app/components/molecules/medications/CreateMedicationDialog.vue`**, **`front/app/components/molecules/medications/UpdateUnitsDialog.vue`**, **`front/app/components/molecules/medications/InfoDialog.vue`**, **`front/app/components/molecules/medications/Table.vue`**, **`front/app/components/molecules/PillMenu.vue`**, **`front/app/components/atoms/Pill.vue`**, & **`front/app/store/medications.ts`** (Modify)
    * **Type / Scope:** Medication UI & Duplicate Guard
    * **Proposed Changes:** Initialize and reset `unit: 'pills'` in `CreateMedicationDialog.vue`, add a `Pills` / `ml` toggle in manual mode, preserve auto-scan-and-add when `unit === 'ml'` and `quantity > 1`, keep the dialog open and focus the `ml / Bottle` input when scanned volume falls back to `1`, and prevent `findDuplicateMedication` from matching across mismatched `unit`s. Keep `unit` immutable in `UpdateUnitsDialog.vue` while adapting labels (`ml / Bottle` vs `Pills / Box`). Update `Pill.vue` and `Table.vue` quick `+`/`-` buttons to step `5` for `'ml'` (`decrement` capped client-side via `Math.min(5, med.quantity)`) and disable `-` only at `quantity <= 0`. Render `<qty> ml` in `InfoDialog.vue` and bottle-specific copy in `PillMenu.vue`.
17. **`front/app/components/molecules/reminder/ReminderCreationDialog.vue`**, **`front/app/components/molecules/reminder/EditDialog.vue`**, **`front/app/components/molecules/reminder/Card.vue`**, **`front/app/components/molecules/reminder/DataTable.vue`**, **`front/app/components/molecules/reminder/ConfirmationDialog.vue`**, **`front/app/pages/reminders/index.vue`**, **`front/app/locales/en.json`**, & **`front/app/locales/fr.json`** (Modify)
    * **Type / Scope:** Reminder UI & Locales
    * **Proposed Changes:** Pass selected medication `unit` into reminder creation/editing (`ml available`, `ml` dose input, unit-aware insufficient-stock warning), render `<amount> ml` instead of `<amount>x` (e.g. `5 ml` instead of `5x`) in `Card.vue`, `DataTable.vue`, `ConfirmationDialog.vue`, and low-stock toasts, and add all `ml` / bottle locale strings to `en.json` and `fr.json`.

#### Branch 5: `feat/soft-delete-medications`

18. **`back/migrations/v10__add_status_to_medications.ts`** (Create) & **`back/scripts/seed-emulator.ts`** (Modify)
    * **Type / Scope:** Fireway Migration & Emulator Seed Script
    * **Proposed Changes:** Create `v10` using `BigBatch` (`<= 500` chunking) to backfill `status: data.expired ? 'expired' : 'valid'` and `updatedAt: Timestamp.now()` on `medications` documents missing `status`, leaving `expired` untouched during rollout. Update `seed-emulator.ts` to seed `status: 'valid' | 'expired'` on emulator medications.
19. **`back/src/domain/entities/medication.ts`**, **`front/app/types/medication.ts`**, & **`firestore.indexes.json`** (Modify)
    * **Type / Scope:** Domain Types & Firestore Indexes
    * **Proposed Changes:** Add `MedicationStatus = 'valid' | 'expired' | 'disabled'` and optional `deletedAt?: Date` (with frontend `ensureDate` handling `Timestamp | Date`), replace `expired: boolean` with `status: MedicationStatus`, remove obsolete `(uid, expired)` from `firestore.indexes.json`, and add `(email ASC, status ASC, createdAt DESC)` and `(uid ASC, status ASC)` on `medications` plus `(userId ASC, medicationId ASC, status ASC)` on `reminders`.
20. **`back/src/infrastructure/adapters/persistence/firestore-medication-repository-adapter.ts`**, **`back/src/application/usecases/medication/create-medication/create-medication.ts`**, **`back/src/application/usecases/medication/set-expired-status/set-expired-status.ts`**, **`back/src/infrastructure/adapters/external/google-ai-advisor-adapter.ts`**, & **`back/src/infrastructure/adapters/external/google-ai-advisor-adapter.spec.ts`** + **`back/src/infrastructure/adapters/persistence/firestore-medication-repository-adapter.spec.ts`**, **`back/src/application/usecases/medication/create-medication/create-medication.spec.ts`**, **`back/src/application/usecases/medication/increment-medication/increment-medication.spec.ts`**, **`back/src/application/usecases/medication/decrement-medication/decrement-medication.spec.ts`**, **`back/src/application/usecases/medication/update-medication/update-medication.spec.ts`**, **`back/src/application/usecases/medication/set-expired-status/set-expired-status.spec.ts`**, **`back/src/domain/repositories/medication/medication-repository.spec.ts`** (Modify)
    * **Type / Scope:** Medication Backend Persistence, AI Adapter & Unit Tests
    * **Proposed Changes:** Enforce `status: medication.status ?? ((medication as { expired?: boolean }).expired ? 'expired' : 'valid')` in `create`; reject `increment`, `decrement`, `update`, and `setExpiredStatus` mutations on `'disabled'` docs; update `delete` to write `{ status: 'disabled', deletedAt: new Date(), updatedAt: new Date() }`; filter `list` to `status in ['valid', 'expired']`; update `GoogleAiAdvisorAdapter` to map `expired: m.status === 'expired'` (preserving expired warnings while `list()` excludes `'disabled'`); update `setExpiredStatus` to transition only `status === 'valid'` -> `'expired'`; and update all 7 backend test suites above to use `status` and cover `'disabled'` protection.
21. **`back/src/domain/repositories/reminder/reminder-repository.ts`**, **`back/src/infrastructure/adapters/reminder/FirestoreReminderRepositoryAdapter.ts`**, **`back/src/infrastructure/adapters/reminder/FirestoreReminderRepositoryAdapter.spec.ts`**, **`back/src/application/usecases/medication/delete-medication/delete-medication.ts`**, **`back/src/application/usecases/medication/delete-medication/delete-medication.spec.ts`**, **`back/src/infrastructure/entry-points/medication/delete/index.ts`**, & **`back/src/infrastructure/entry-points/medication/delete/index.spec.ts`** (Modify)
    * **Type / Scope:** Soft-Delete Reminder Cleanup & Tests
    * **Proposed Changes:** Add `findPendingIdsByMedication(userId: string, medicationId: string): Promise<ReminderId[]>` to `ReminderRepository` / `FirestoreReminderRepositoryAdapter` querying `(userId, medicationId, status == 'pending')`; chunk `FirestoreReminderRepositoryAdapter.delete` batches at `<= 500` (keeping it as single owner of `Promise.allSettled` Cloud Task cancellation); inject `ReminderRepository` into `DeleteMedication` (wired in `delete/index.ts`) to check existing medication ownership/status (no-op if `'disabled'`), delete pending reminders **before** calling `medicationRepo.delete` (`status: 'disabled'`), and preserve `done`/`failed` history. Update unit tests for use case, entry point, and adapter (including `> 500` chunking).
22. **`front/app/pages/reminders/index.vue`**, **`front/app/store/medications.ts`**, **`front/app/pages/medications/index.vue`**, **`front/app/layouts/default.vue`**, **`front/app/components/organisms/Pills.vue`**, **`front/app/components/molecules/medications/Table.vue`**, **`front/app/components/molecules/medications/CreateMedicationDialog.vue`**, **`front/app/components/atoms/Pill.vue`**, **`front/app/components/molecules/PillMenu.vue`**, **`front/app/components/molecules/reminder/EditDialog.vue`**, **`front/app/locales/en.json`**, & **`front/app/locales/fr.json`** (Modify)
    * **Type / Scope:** Frontend Status Migration, Pre-Delete Warning & `EditDialog` Fix
    * **Proposed Changes:** Filter active medications (`where('status', 'in', ['valid', 'expired'])`) in `useMedicationsStore`; replace all `.expired` checks in `Pills.vue`, `Table.vue`, `Pill.vue`, `reminders/index.vue`, `default.vue`, `CreateMedicationDialog.vue` (init `status: 'valid'`), and `checkAndUpdateExpiredMedications` with `status === 'expired'` / `'valid'`; ensure `findDuplicateMedication` checks only active meds; read `useReminderStore().reminders` in `PillMenu.vue` and `Table.vue` before soft-deleting to warn about pending reminders; propagate `medicationId` into `ReminderGroup.medications` in `reminders/index.vue`, match by `medicationId` in `EditDialog.vue`, and require `!!med.medication?.medicationId` in `isFormInvalid` (blocking save if the medication is `'expired'` or `'disabled'`).

### Verification Plan

* **Compilation / Build:**
  * Backend: `yarn --cwd back build` and `yarn --cwd back typecheck`
  * Frontend: `yarn --cwd front typecheck` and `yarn --cwd front generate`
* **Unit Tests:**
  * Backend: `yarn --cwd back test` (Jest suite covering `firebase-fcm-adapter.spec.ts`, `mapper.spec.ts`, `fetch-tunisian-medication.spec.ts`, `update-reminders-status.spec.ts`, `delete-medication.spec.ts`, `set-expired-status.spec.ts`, `create-medication.spec.ts`, `increment-medication.spec.ts`, `decrement-medication.spec.ts`, `update-medication.spec.ts`, `medication-repository.spec.ts`, `firestore-medication-repository-adapter.spec.ts`, `FirestoreReminderRepositoryAdapter.spec.ts`, `google-ai-advisor-adapter.spec.ts`).
  * Frontend: `yarn --cwd front test` (Vitest suite covering `tests/locales/i18n-parity.spec.ts`, `tests/composables/useNotifications.spec.ts`, `tests/store/reminder.spec.ts`, `parseDate.spec.ts`, `useBarcodeParser.spec.ts`).
* **Static Analysis & Linting:**
  * `yarn --cwd back lint`
  * `yarn --cwd front lint`
* **Integration / Emulator & Manual Verification (per branch before merge):**
  * **Branch 1:** Build PWA (`yarn --cwd front generate` / `yarn --cwd front preview`) and verify against Firebase Messaging: background standard Console `notification` displays once with no reminder buttons and opens `/medications`; background `reminder` opens `/reminders?action=confirm` (including offline cold-start via `NavigationRoute`); background `low_stock` opens `/medications`; foreground `onMessage` shows interactive toast for `'reminder'`, `'warning'` toast with `'View'` button for `'low_stock'`, and `'info'` toast for standard Console messages.
  * **Branch 2:** Start Firebase emulators + dev server (`yarn --cwd front dev`), confirm a `pending` treatment via card checkmark on `/reminders`, and verify status flips to `done` (`Treatment completed`), progress reaches `100%`, and success toast renders without page refresh.
  * **Branch 3:** Run `yarn --cwd front test` (`i18n-parity.spec.ts`) and verify `/medications`, `/reminders`, `/prescriptions`, and `/login` render zero raw translation keys or English leftovers in `fr`.
  * **Branch 4:** Verify barcode/catalog scan for `"10 ampoules de 10 ml"` (`pills`), `"FL/60ML"` (`ml`, auto-add `60`), unparseable liquid (stays open on `ml` input), `5 ml` +/- step clamping at `0`, and edge-triggered `ml` low-stock threshold alerts (firing once when crossing threshold, not on repeated `0 -> 0`).
  * **Branch 5:** Deploy indexes locally, run `yarn --cwd back migrate` (`v10` idempotency check) + `yarn --cwd back seed`, soft-delete a medication linked to `pending` and `done` reminders, verify `pending` reminders & Cloud Tasks are removed while `done` reminders and `status: 'disabled'` medication doc remain in Firestore, verify mutations on `'disabled'` docs fail, and confirm re-scanning creates a new `'valid'` document.

--------------------------------------------------------------------------------

*Drafted with EGM*
