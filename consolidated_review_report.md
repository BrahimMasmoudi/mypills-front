# Consolidated Design Review Report — Hybrid Zero/Low-Cost Assistant

* **Target Document:** `docs/designs/hybrid-zero-cost-assistant.md`
* **Stages Executed:** Stage 5 (Initial Zoom Out), Stage 6 (Comprehension Test), Stage 7 (Critic Review), Stage 8 (Intermediate Zoom Out), Stage 9 (Implementation Readiness Test)
* **Overall Status:** **Not Ready for Implementation** — 4 Blockers, 7 Majors, and 5 Nits must be resolved before coding.

---

## Consolidated Action Items

### 🔴 Blockers

* **B1 — Non-Existent `useReminderStore().createReminder` & Missing `CreateReminderRequest` Mapping**
  * **Finding**: `useReminderStore` (`front/app/store/reminder.ts`) exposes `createSchedule(payload: CreateReminderRequest)` (requiring `{ sicknessName, medication, startDate, endDate, doses, timezone }`) and `deleteReminders(reminderGroup)`, NOT `createReminder`. Additionally, `useMedicationsStore` write methods (`incrementPills`, `decrementPills`, `deletePills`) require full `Medication` objects.
  * **Action**: Align store method calls to `createSchedule` (either providing default `sicknessName`/`startDate=endDate` in the quick-reminder template or routing `Set reminder` to the existing `ReminderCreationDialog`) and pass full `Medication` objects from `useMedicationsStore`.

* **B2 — Template Count & Starter Chip Mismatch (`'reminders'` & `Delete` Scope)**
  * **Finding**: Goals, Mermaid, and `AssistantTemplateBuilder.vue` list 4 starter chips (`Check expiring`, `Update stock`, `Set reminder`, `Delete`), while `AssistantTemplateId` defines 5 IDs (including `'reminders'`) and omits `deleteReminders`. `Update stock` also lacks an operation direction slot (`take` vs `add`) and box-to-pill conversion rule.
  * **Action**: Align starter chips with `AssistantTemplateId` (e.g., 4–5 explicit starters: `Check expiring`, `Check reminders`, `Update stock` with `take`/`add` slot, `Delete` or `Set reminder`), and define exact slot schemas and defaults per template.

* **B3 — Unspecified `localAction` Discriminated Union & `confirmAction` State Machine**
  * **Finding**: `localAction.payload` is typed as `Record<string, unknown>`, `confirmAction` lacks an `'executing'` submission lock against double-taps, and Zoom-Out flags double-confirmation ceremony for non-destructive deterministic templates.
  * **Action**: Use a typed discriminated union for `localAction` (or execute non-destructive writes directly on Submit with confirmation only for `Delete`), and add an `'executing'` lock state if `AssistantActionCard` is used.

* **B4 — Reinventing Existing CRUD Dialogs vs. Scope Calibration**
  * **Finding**: `default.vue` already provides a global `<v-speed-dial>` FAB for `Add Medication`, `Create Reminder`, and `Scan Document`. Rebuilding multi-slot forms for `Set reminder` inside a chat popover duplicates existing Vuetify dialogs.
  * **Action**: Keep `$0` chat templates focused on fast 1–2 slot actions (`Check expiring`, `Check reminders`, `Update stock` take/add, `Delete` medication) and optionally launch `ReminderCreationDialog` / `CreateMedicationDialog` for multi-field creation.

---

### 🟡 Majors

* **M1 — `useAssistantStore.messagesQuery` Is NOT Currently Gated by `isSuperUser`**
  * **Finding**: `front/app/store/assistant.ts` only checks `if (!uid) return null`, not `userStore.isSuperUser`. Opening the modal to `normal` users without adding `!userStore.isSuperUser` will trigger Firestore reads.
  * **Action**: Explicitly add `if (!uid || !userStore.isSuperUser) return null` in `useAssistantStore`.

* **M2 — Unverified Store Hydration on Global Modal Entry**
  * **Finding**: `useMedicationsStore` and `useReminderStore` may not be hydrated if the user opens the global modal from a route that hasn't initialized them.
  * **Action**: Call `initMedications()` / `initReminders()` if uninitialized when opening the assistant modal or running a template read.

* **M3 — Conflicting `useAssistantStore` Method Names & `AssistantChat.vue` Migration Scope**
  * **Finding**: Technical Plan names `runExpiringTemplate` / `proposeLocalWrite` / `confirmLocalAction`, while Detailed Plan names `executeReadTemplate` / `proposeWriteTemplate` / `confirmAction`. `AssistantChat.vue` also references `assistantStore.messages` in 5 places (`clear`, empty state, `v-for`, `latestAssistantMessageId`, scroll `watch`) and lacks `useUserStore`.
  * **Action**: Standardize method names across both sections and list all 5 `messages` -> `allMessages` updates + `examplePrompts` gating for `normal` users.

* **M4 — Dead-Code Backend Telemetry (`resolutionPath: 'template'`)**
  * **Finding**: `HandleAssistantMessage` is never invoked by client-side templates, so `'template'` can never be logged there.
  * **Action**: Drop `resolutionPath: 'template'` from `HandleAssistantMessage` (or use client-side Firebase Analytics if needed).

* **M5 — `localMessages` Persistence, Sorting & `clearThread` Split**
  * **Finding**: Merging ephemeral `localMessages` with Firestore `messages` causes template turns to vanish on reload while Gemini turns persist, and `clearThread` / `Timestamp | Date` sorting need explicit handling.
  * **Action**: Persist `localMessages` in `localStorage` keyed by `uid` (cleared on sign-out and `clearThread`), and normalize `Timestamp | Date` in `allMessages` sorting.

* **M6 — Inconsistent Store vs. `onCall` Endpoint Names**
  * **Finding**: `decrementPills`/`deletePills` (Pinia) vs `decrementMedication`/`deleteMedication` (`onCall`) are mixed across L48, L71, L88, L133.
  * **Action**: Use Pinia store action names consistently for client-side calls and note the underlying `onCall` function names only in Security.

* **M7 — Uncalibrated Claims**
  * **Finding**: Claims like `"guarantee valid typed parameters"`, `"Maintains 100% EN/FR parity"`, and `"Verifies ... offline"` overstate UI constraints / pre-implementation test results.
  * **Action**: Calibrate wording to factual pre-implementation statements.

---

### 🟢 Nits

* **N1**: Replace colloquial `"Mad-Libs"` with `"fill-in-the-blank sentence template"` and `"complete $0 guided experience"` / `"exclusively"` with factual wording.
* **N2**: Quote Mermaid node labels containing `/` or `<br/>`, remove backslash escaping on `\$0`, and write `front/app/locales/fr.json` explicitly.
* **N3**: Add mobile `<v-menu>` `max-height` / keyboard handling and ARIA menu semantics on slot chips.
* **N4**: Define `assistant.templates.*` i18n key structure and `AssistantTemplateBuilder.vue` emitted event contract.
* **N5**: Clarify exact verification commands (`yarn --cwd front ...` / `yarn --cwd back ...`).

---

## Traceability Matrix

| Consolidated ID | Source Stage(s) & Raw Finding IDs |
| --- | --- |
| **B1** (`createSchedule` & full `Medication` arg) | Stage 8 #3; Stage 9 Codebase #1, #3 |
| **B2** (Starter chips vs 5 IDs, `Update stock` direction) | Stage 6 #2, #4, #5; Stage 7 Design #1, #2, Structural #2; Stage 8 #5; Stage 9 Readiness #1, #2 |
| **B3** (`localAction` union, submission lock, confirmation) | Stage 5 Zoom-Out #1; Stage 7 Design #6; Stage 8 #2; Stage 9 Readiness #3 |
| **B4** (Reinventing CRUD dialogs) | Stage 5 Zoom-Out #2; Stage 8 #1 |
| **M1** (`messagesQuery` missing `isSuperUser` guard) | Stage 8 #3; Stage 9 Codebase #2 |
| **M2** (Store hydration guard) | Stage 5 Inventive #2; Stage 7 Design #4; Stage 8 #3 |
| **M3** (Store method names & `AssistantChat.vue` scope) | Stage 6 #1; Stage 7 Style #1; Stage 9 Readiness #6, Codebase #4 |
| **M4** (Dead-code `resolutionPath: 'template'`) | Stage 5 Inventive #4; Stage 6 #6; Stage 7 Design #3, Structural #3, Style #3; Stage 8 #5 |
| **M5** (`localMessages` persistence, sorting, clear) | Stage 5 Inventive #1; Stage 6 #7; Stage 7 Design #5; Stage 8 #4; Stage 9 Readiness #7 |
| **M6** (Store vs `onCall` naming) | Stage 6 #3; Stage 7 Design #1, Structural #1, Style #2 |
| **M7** (Uncalibrated claims) | Stage 7 Style #4 |
| **N1–N5** (Style, Mermaid, mobile ARIA, i18n keys, commands) | Stage 6 #8; Stage 7 Design #7, Structural #4–5, Style Nit #1–5; Stage 8 #6; Stage 9 Readiness #4, #5, #8–11 |
