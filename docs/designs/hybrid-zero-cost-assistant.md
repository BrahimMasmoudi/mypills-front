# MyPills Zero/Low-Cost Hybrid Assistant

*   **Author:** BrahimMasmoudi
*   **Status:** Proposed
*   **Date:** 2026-12-17

--------------------------------------------------------------------------------

## Overview

The MyPills floating assistant modal currently requires `gemini-2.5-flash` (`AssistantAiGateway`) for every interaction, which limits rollout to `super_user` accounts due to API cost. This design extends the assistant modal into a two-tier hybrid experience built with Vuetify: (1) a $0 guided fill-in-the-blank sentence template layer with inline `<v-menu>` slot chips and client-side reads against hydrated Pinia stores, and (2) the existing `gemini-2.5-flash` free-text input reserved for `super_user` accounts.

## The Problem

1.  **Per-User LLM Cost Blocks Broad Rollout**: Opening free-text Gemini chat to all users creates unpredictable Pay-as-you-go token costs.
2.  **Free-Text Regex Fragility**: Replacing Gemini with a hand-rolled EN/FR regex parser introduces accent/conjugation bugs and produces dead-end failures when non-`super_user` accounts type unrecognized phrasing.
3.  **Unnecessary Backend Reads**: Routing simple inventory or reminder lookups through Cloud Functions incurs Function invocations and Firestore read charges for data already hydrated in `useMedicationsStore` and `useReminderStore`.

## Goals

*   **$0 Guided Sentence Templates**: Provide 4 bilingual (EN/FR) intent-starter chips (`Check expiring`, `Check reminders`, `Update stock`, `Delete medication`) that load fill-in-the-blank sentence templates using Vuetify `<v-menu>` and `<v-chip>` slot selectors.
*   **Client-Side Reads & Safe Writes**: Execute read-only template queries client-side against `useMedicationsStore` and `useReminderStore` ($0 Gemini, $0 extra Firestore reads). Execute non-destructive stock adjustments directly on Submit, and render an `AssistantActionCard` confirmation step for destructive deletions before calling existing authenticated Pinia/`onCall` actions.
*   **Strict Two-Tier Gating**: Allow `normal` users to use the $0 template/chip mode (hiding the free-text AI input and Firestore chat subscription), while `super_user` accounts retain both the $0 templates and the `gemini-2.5-flash` free-text input.
*   **Zero Quota Burn on Templates**: Ensure template/chip interactions do not decrement `assistant_usage/{uid}`.

## Non-Goals

*   **Free-Text EN/FR Regex Parser**: Do not build a custom natural-language regex parser for non-`super_user` accounts.
*   **Multi-Field Creation Templates**: Multi-field medication creation (`CreateMedicationDialog`) and reminder scheduling (`ReminderCreationDialog`) remain in the existing Vuetify `+` speed-dial dialogs.
*   **Self-Hosted or Heavy Client Models**: No Ollama/vLLM servers or multi-gigabyte WebLLM downloads.

## Open Questions

None.

## Critical User Journeys (CUJs)

### CUJ 1: $0 Read Query via Intent Starter & Inline Slots (`normal` or `super_user`)

*   **Given**: An authenticated user opens the floating assistant modal from any route.
*   **When**: The user taps `"Check expiring"` (or `"Check reminders"`) and selects `[30 days ▼]` (or `[pending ▼]`) from the inline Vuetify `<v-menu>` slot.
*   **Then**: `useAssistantStore` ensures `useMedicationsStore` / `useReminderStore` are hydrated, filters locally, and appends the matching results bubble at $0 Gemini cost.

### CUJ 2: $0 Stock Update & Confirmed Delete via Sentence Template (`normal` or `super_user`)

*   **Given**: An authenticated user has `Doliprane` in `useMedicationsStore`.
*   **When**: The user taps `"Update stock"`, selects `[used ▼]`, `[2 ▼]`, `[pills ▼]`, `[Doliprane ▼]`, and clicks Submit.
*   **Then**: `useMedicationsStore().decrementPills(medication, 2)` executes directly and appends a confirmation summary bubble. If the user taps `"Delete medication"` and selects `[Doliprane ▼]`, an `AssistantActionCard` (`Confirm` / `Cancel`) renders first and calls `useMedicationsStore().deletePills(medication)` only on `Confirm`.

### CUJ 3: Free-Text Natural Language (`super_user` only)

*   **Given**: A `super_user` opens the assistant modal.
*   **When**: The user types a custom multi-part request in the free-text input.
*   **Then**: The request routes to `assistantChat` (`gemini-2.5-flash`) as before, while `normal` users only see the guided template bar and starter chips.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### High-Level Architecture & Data Flow

```mermaid
flowchart TD
    User["Authenticated User"] --> Fab["Vuetify v-fab in default.vue"]
    Fab --> Modal["AssistantChat.vue Modal"]
    Modal --> Starters["4 Intent Starter v-chips"]
    Starters --> Builder["AssistantTemplateBuilder.vue (Inline v-menu slots)"]
    Builder -->|"Read template"| LocalStores["Pinia Stores (useMedicationsStore / useReminderStore)"]
    LocalStores --> LocalBubble["Local Assistant Bubble ($0 Gemini / $0 extra reads)"]
    Builder -->|"Update stock"| DirectWrite["useMedicationsStore (decrementPills / incrementPills)"]
    Builder -->|"Delete medication"| PreviewCard["Local AssistantActionCard (Confirm / Cancel)"]
    PreviewCard -->|"Confirm"| DeleteFn["useMedicationsStore.deletePills"]
    Modal -->|"super_user only: free text"| ChatFn["assistantChat onCall (gemini-2.5-flash)"]
```

### Frontend Components (`front/`)

1.  **Layout Gating (`front/app/layouts/default.vue`)**:
    *   Change the floating `<v-fab>` + modal visibility from `v-if="userStore.isSuperUser"` to `v-if="userStore.user"` so authenticated `normal` users can open the $0 template mode.
    *   Keep the free-text `<v-textarea>` + send button in `AssistantChat.vue` gated by `v-if="userStore.isSuperUser"`.

2.  **Client-Side Template Store & Local Feed (`front/app/store/assistant.ts`)**:
    *   Gate VueFire `useCollection` subscription explicitly with `if (!uid || !userStore.isSuperUser) return null` so `normal` users incur zero Firestore chat reads.
    *   Persist `localMessages` in `localStorage` keyed by `mypills_assistant_local_${uid}` (cleared on sign-out and `clearThread()`) and merge with Firestore `messages` into `allMessages` using normalized `Timestamp | Date` sorting.
    *   Add an `ensureStoresHydrated()` helper calling `useMedicationsStore().initMedications()` / `useReminderStore().initReminders()` if uninitialized before reading.
    *   Implement unified template methods:
        *   `executeReadTemplate(templateId, params, locale)`: runs `'expiring'` or `'reminders'` locally against hydrated stores and appends user + assistant bubbles.
        *   `executeWriteTemplate(templateId, params, locale)`: runs `'updateStock'` directly (`decrementPills` / `incrementPills`, converting `boxes` via `medication.unitsPerBox ?? 1`).
        *   `proposeLocalDelete(medication, locale)`: appends a local `AssistantMessage` with `actionPreview` (`status: 'pending'`, `source: 'local'`, `localAction: { storeAction: 'deletePills', medicationId }`).
        *   `confirmAction(messageId, action)`: for local messages, locks `'executing'` -> runs `useMedicationsStore().deletePills(medication)` -> transitions `'consumed'` / `'failed'` (or `'cancelled'`); for cloud messages, calls `assistantConfirm`.

3.  **Vuetify Sentence Template Builder (`front/app/components/molecules/assistant/AssistantTemplateBuilder.vue`)**:
    *   Displays 4 starter `<v-chip>`s (`Check expiring`, `Check reminders`, `Update stock`, `Delete medication`).
    *   Renders the active template sentence with clickable `<v-chip>` slots backed by Vuetify `<v-menu :close-on-content-click="false" max-height="320">` and ARIA attributes (`aria-haspopup="menu"`):
        *   **`expiring`**: `"Show medications expiring within [30 days ▼]"`
        *   **`reminders`**: `"Show [pending ▼] reminders"`
        *   **`updateStock`**: `"I [used ▼] [2 ▼] [pills ▼] of [Medication ▼]"`
        *   **`deleteMedication`**: `"Delete [Medication ▼]"`
    *   Submit `<v-btn>` is enabled once all required slots are selected.

4.  **i18n (`front/app/locales/en.json`, `front/app/locales/fr.json`)**:
    *   Add `assistant.templates.*` EN/FR strings for starter chips, sentence template segments, slot placeholders, presets, and local read/write result summaries.

### Backend Components (`back/`)

*   Keep `assistantChat`, `assistantConfirm`, and `assistantClearThread` unchanged for `super_user` free-text AI sessions.
*   Add `resolutionPath: 'gemini_fallback'` to `HandleAssistantMessage` turn completion logs.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Free-Text Deterministic EN/FR Regex Parser

*   **Pros**: Allows users to type free-form text without calling an LLM.
*   **Cons**: Brittle across French accents, conjugations, typos, and relative dates; produces dead-end failures when non-`super_user` accounts type unrecognized phrasing.
*   **Reason for Rejection**: Replaced by Vuetify fill-in-the-blank sentence templates with inline `<v-menu>` slot selectors, which constrain inputs to predefined slots and typed fields at $0 cost.

### Alternative B: Free-Tier Gemini Key for All Users

*   **Pros**: Zero token billing on Google AI Studio free tier.
*   **Cons**: Enforces strict shared RPM/RPD limits across all users and free-tier terms allow prompt/response use for model improvement on medication data.
*   **Reason for Rejection**: Rejected due to quota ceilings and health-data privacy terms.

### Alternative C: Self-Hosted Open Model (Ollama / Cloud Run GPU) or Client-Side WebLLM

*   **Pros**: Zero per-token API fees.
*   **Cons**: User is on Firebase Hosting/Functions (no self-hosting; fixed monthly GPU/RAM costs exceed Pay-as-you-go `gemini-2.5-flash`), and WebLLM requires multi-gigabyte downloads unsuitable for mobile browsers.
*   **Reason for Rejection**: Rejected due to infrastructure and mobile weight constraints.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Cost & Quota**: Template/chip reads and writes incur $0 Gemini API cost and never decrement `assistant_usage/{uid}`; `assistant_usage/{uid}` remains reserved strictly for `super_user` `gemini-2.5-flash` calls.
*   **Security**: `assistantChat`, `assistantConfirm`, and `assistantClearThread` remain enforced `super_user`-only on the backend; template writes execute through existing authenticated, App Check-protected `onCall` endpoints (`decrementMedication`, `incrementMedication`, `deleteMedication`).
*   **UI & Accessibility**: Built with Vuetify interactive components (`v-fab`, `v-menu`, `v-chip`, `v-list`, `v-text-field`, `v-card`), Vuetify CSS theme variables for light/dark mode parity, and keyboard/ARIA menu semantics.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `front/app/types/assistant.ts` (Modify)
*   **Type / Scope**: Frontend Assistant Types
*   **Proposed Changes**: Add `AssistantTemplateId = 'expiring' | 'reminders' | 'updateStock' | 'deleteMedication'`, `AssistantMessageSource = 'local' | 'cloud'`, `LocalAssistantAction = { storeAction: 'deletePills'; medicationId: string }`, optional `source?: AssistantMessageSource` on `AssistantMessage`, and `localAction?: LocalAssistantAction` on `AssistantActionPreview`.
*   **Rationale**: Distinguishes $0 local template messages/actions from Firestore-persisted `super_user` AI messages.

#### 2. `front/app/store/assistant.ts` (Modify)
*   **Type / Scope**: Frontend Assistant Pinia Store
*   **Proposed Changes**:
    *   Gate VueFire `messagesQuery` with `if (!uid || !userStore.isSuperUser) return null`.
    *   Persist `localMessages` in `localStorage` (`mypills_assistant_local_${uid}`), clear on sign-out and `clearThread()`, and merge with `messages` into `allMessages` sorted by normalized timestamp.
    *   Add `ensureStoresHydrated()`, `executeReadTemplate`, `executeWriteTemplate`, `proposeLocalDelete`, and update `confirmAction` with `'executing'` lock for local deletes.
*   **Rationale**: Delivers $0 reads and authenticated writes using existing Pinia store actions without altering backend confirmation security.

#### 3. `front/app/components/molecules/assistant/AssistantTemplateBuilder.vue` (Create)
*   **Type / Scope**: Frontend Vuetify Template Builder Component
*   **Proposed Changes**: Build `<script setup lang="ts">` component rendering the 4 starter `<v-chip>`s and inline `<v-menu>` slot selectors (`expiring`, `reminders`, `updateStock`, `deleteMedication`), emitting `run-template` with typed params.
*   **Rationale**: Constrains inputs to predefined slots and typed fields using Vuetify components.

#### 4. `front/app/components/molecules/assistant/AssistantChat.vue` (Modify)
*   **Type / Scope**: Frontend Chat Modal UI
*   **Proposed Changes**:
    *   Import `useUserStore`; gate free-text `<v-textarea>`, send `<v-btn>`, and `examplePrompts` behind `userStore.isSuperUser`.
    *   Update all 5 references (`clear` button, empty state, `v-for`, `latestAssistantMessageId`, scroll `watch`) from `assistantStore.messages` to `assistantStore.allMessages`.
    *   Mount `<AssistantTemplateBuilder>` in the empty state and as a toggleable quick-action bar.
*   **Rationale**: Exposes the guided template builder to all authenticated users while preserving free-text Gemini chat for `super_user` accounts.

#### 5. `front/app/layouts/default.vue` (Modify)
*   **Type / Scope**: Frontend Floating Assistant Trigger
*   **Proposed Changes**: Change `v-if="userStore.isSuperUser"` on the assistant `<v-fab>` and `<v-menu>`/`<v-dialog>` wrapper to `v-if="userStore.user"`.
*   **Rationale**: Exposes the $0 template assistant modal to all authenticated users while keeping `super_user` AI gated.

#### 6. `front/app/locales/en.json` & `front/app/locales/fr.json` (Modify)
*   **Type / Scope**: Bilingual Localization
*   **Proposed Changes**: Add `assistant.templates.*` EN/FR keys for starter chips, sentence template segments, slot placeholders, presets, and local read/write result messages.
*   **Rationale**: Required to pass `i18n-parity.spec.ts` for EN/FR key parity.

#### 7. `back/src/application/usecases/assistant/handle-assistant-message.ts` (Modify)
*   **Type / Scope**: Backend Telemetry
*   **Proposed Changes**: Include `resolutionPath: 'gemini_fallback'` in `HandleAssistantMessage` turn completion logs.
*   **Rationale**: Explicitly identifies Gemini-backed turns in Cloud Logging.

#### 8. `front/tests/store/assistant.spec.ts` (Modify)
*   **Type / Scope**: Frontend Vitest Tests
*   **Proposed Changes**: Add unit tests for `executeReadTemplate`, `executeWriteTemplate`, `proposeLocalDelete` + `confirmAction` (`'consumed'` and `'failed'` states), `clearThread` for `normal` vs `super_user`, and `allMessages` sorting with mocked stores.
*   **Rationale**: Covers `useAssistantStore` template methods and two-tier gating offline with mocked stores.

### Verification Plan

*   **TypeScript Checks**: `yarn --cwd front typecheck` and `yarn --cwd back typecheck`.
*   **Builds**: `yarn --cwd front build` and `yarn --cwd back build`.
*   **Linting**: ESLint on all modified frontend and backend files.
*   **Unit Tests**: `yarn --cwd front test` (`assistant.spec.ts`, `i18n-parity.spec.ts`) and `yarn --cwd back test`.

--------------------------------------------------------------------------------

*Drafted with EGM*
