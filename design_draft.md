# MyPills Zero/Low-Cost Hybrid Assistant

*   **Author:** BrahimMasmoudi
*   **Status:** Draft
*   **Date:** 2026-12-17

--------------------------------------------------------------------------------

## Overview

The MyPills floating assistant modal currently requires `gemini-2.5-flash` (`AssistantAiGateway`) for every interaction, which limits rollout to `super_user` accounts due to API cost. This design extends the assistant modal into a two-tier hybrid experience built with Vuetify: (1) a \$0 guided fill-in-the-blank sentence template ("Mad-Libs") layer with inline `<v-menu>` slot chips and client-side reads against hydrated Pinia stores, and (2) the existing `gemini-2.5-flash` free-text input reserved for `super_user` accounts.

## The Problem

1.  **Per-User LLM Cost Blocks Broad Rollout**: Opening free-text Gemini chat to all users creates unpredictable Pay-as-you-go token costs.
2.  **Free-Text Regex Fragility**: Replacing Gemini with a hand-rolled EN/FR regex parser introduces accent/conjugation bugs and produces dead-end failures when non-`super_user` accounts type unrecognized phrasing.
3.  **Unnecessary Backend Reads**: Routing simple inventory or reminder lookups through Cloud Functions incurs Function invocations and Firestore read charges for data already hydrated in `useMedicationsStore` and `useReminderStore`.

## Goals

*   **\$0 Guided Sentence Templates**: Provide 4 bilingual (EN/FR) intent-starter chips (`Check expiring`, `Update stock`, `Set reminder`, `Delete`) that load fill-in-the-blank sentence templates using Vuetify `<v-menu>` and `<v-chip>` slot selectors.
*   **Client-Side Reads & Confirmed Writes**: Execute read-only template queries client-side against `useMedicationsStore` and `useReminderStore` (\$0 Gemini, \$0 extra Firestore reads), and render an `AssistantActionCard` confirmation step for template writes before calling existing authenticated `onCall` endpoints.
*   **Strict Two-Tier Gating**: Allow `normal` users to use the \$0 template/chip mode (hiding the free-text AI input), while `super_user` accounts retain both the \$0 templates and the `gemini-2.5-flash` free-text input.
*   **Zero Quota Burn on Templates**: Ensure template/chip interactions do not decrement `assistant_usage/{uid}`.

## Non-Goals

*   **Free-Text EN/FR Regex Parser**: Do not build a custom natural-language regex parser for non-`super_user` accounts.
*   **5+ Field Creation Templates**: Multi-field medication creation (`CreateMedicationDialog`) remains in the existing Vuetify `+` speed-dial dialogs.
*   **Self-Hosted or Heavy Client Models**: No Ollama/vLLM servers or multi-gigabyte WebLLM downloads.

## Open Questions

None.

## Critical User Journeys (CUJs)

### CUJ 1: \$0 Read Query via Intent Starter & Inline Slots (`normal` or `super_user`)

*   **Given**: An authenticated user opens the floating assistant modal.
*   **When**: The user taps the `"Check expiring"` starter chip and selects `[30 days ▼]` from the inline Vuetify `<v-menu>` slot.
*   **Then**: The client filters `useMedicationsStore().medications` locally and appends the matching medications bubble at \$0 cost.

### CUJ 2: \$0 Write Proposal & Confirmation via Mad-Libs Template (`normal` or `super_user`)

*   **Given**: An authenticated user has `Doliprane` in `useMedicationsStore`.
*   **When**: The user taps `"Update stock"`, selects `[2 ▼]` and `[Doliprane ▼]` from the inline `<v-menu>` slots, and submits.
*   **Then**: An `AssistantActionCard` renders in the chat feed (`Confirm` / `Cancel`). Clicking `Confirm` calls the existing authenticated `decrementPills` / `incrementPills` `onCall` endpoint (or `createReminder` / `deletePills` / `deleteReminders`) and displays the result.

### CUJ 3: Free-Text Natural Language (`super_user` only)

*   **Given**: A `super_user` opens the assistant modal.
*   **When**: The user types a custom multi-part request in the free-text input.
*   **Then**: The request routes to `assistantChat` (`gemini-2.5-flash`) as before, while `normal` users only see the guided template bar and starter chips.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### High-Level Architecture & Data Flow

```mermaid
flowchart TD
    User[Authenticated User] --> Fab[Vuetify v-fab in default.vue]
    Fab --> Modal[AssistantChat.vue Modal]
    Modal --> Starters[4 Intent Starter v-chips]
    Starters --> Builder[AssistantTemplateBuilder.vue<br/>Inline v-menu + v-chip slots]
    Builder -->|Read template| LocalStores[Client-side Pinia Stores<br/>useMedicationsStore / useReminderStore]
    LocalStores --> LocalBubble[Local Assistant Bubble<br/>$0 Gemini / $0 Firestore]
    Builder -->|Write template| PreviewCard[Local AssistantActionCard<br/>Confirm / Cancel]
    PreviewCard -->|Confirm| ExistingFn[Existing Authenticated onCall<br/>decrementPills / createReminder / deletePills / deleteReminders]
    Modal -->|super_user only: free text| ChatFn[assistantChat onCall<br/>gemini-2.5-flash]
```

### Frontend Components (`front/`)

1.  **Layout Gating (`front/app/layouts/default.vue`)**:
    *   Change the floating `<v-fab>` + modal visibility from `v-if="userStore.isSuperUser"` to `v-if="userStore.user"` so authenticated `normal` users can open the \$0 template mode.
    *   Keep the free-text `<v-textarea>` + send button in `AssistantChat.vue` gated by `v-if="userStore.isSuperUser"`.

2.  **Client-Side Template Store & Local Feed (`front/app/store/assistant.ts`)**:
    *   For `super_user` accounts, continue subscribing to `users/{uid}/assistantThreads/default/messages` via VueFire.
    *   Add a reactive `localMessages` array in `useAssistantStore` (merged chronologically with Firestore messages when `isSuperUser`, or used standalone for `normal` users) so template reads, write proposals, and confirmation results appear in the same Vuetify chat stream without extra Firestore reads/writes.
    *   Implement deterministic template executors in `useAssistantStore`:
        *   `runExpiringTemplate(withinDays)`: filters `useMedicationsStore().medications` by `expiryDate` and appends a formatted EN/FR assistant bubble.
        *   `runRemindersTemplate(status)`: filters `useReminderStore().reminders` by status and appends a formatted EN/FR assistant bubble.
        *   `proposeLocalWrite(actionType, args, summary)`: appends a local `AssistantMessage` with `actionPreview` (`status: 'pending'`, `source: 'local'`).
        *   `confirmLocalAction(messageId, action)`: executes the existing Pinia store action (`medicationsStore.decrementPills`, `reminderStore.createReminder`, `medicationsStore.deletePills`, `reminderStore.deleteReminders`) and updates the local `actionPreview.status` to `'consumed'` or `'failed'`.

3.  **Vuetify Mad-Libs Template Builder (`front/app/components/molecules/assistant/AssistantTemplateBuilder.vue`)**:
    *   Displayed when the user taps one of the 4 starter `<v-chip>`s (`Check expiring`, `Update stock`, `Set reminder`, `Delete`) or switches templates.
    *   Renders a localized sentence with inline clickable `<v-chip>` slots backed by Vuetify `<v-menu :close-on-content-click="false">`:
        *   **Medication slot**: `<v-list>` of `useMedicationsStore().medications` (with search filter when >6 items).
        *   **Quantity / Days slot**: preset `<v-chip>`s (`1`, `2`, `3`, `1 box` or `7`, `30`, `60 days`) + numeric `<v-text-field type="number">`.
        *   **Date / Time slot**: preset `<v-chip>`s (`Today`, `Tomorrow`, `08:00`, `09:00`, `20:00`) + native `<v-text-field type="date" / "time">`.
    *   Submit button is enabled once all required slots are selected.

4.  **i18n (`front/app/locales/en.json`, `fr.json`)**:
    *   Add EN/FR strings for starter chips, sentence template segments, slot placeholders, and local read/write result summaries.

### Backend Components (`back/`)

*   Keep `assistantChat`, `assistantConfirm`, and `assistantClearThread` unchanged for `super_user` free-text AI sessions.
*   Add an optional `resolutionPath` field (`'template' | 'gemini_fallback'`) to `HandleAssistantMessage` telemetry logs so usage remains observable without logging PII.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Free-Text Deterministic EN/FR Regex Parser

*   **Pros**: Allows users to type free-form text without calling an LLM.
*   **Cons**: Brittle across French accents, conjugations, typos, and relative dates; produces dead-end failures when non-`super_user` accounts type unrecognized phrasing.
*   **Reason for Rejection**: Replaced by Vuetify Mad-Libs sentence templates with inline `<v-menu>` slot selectors, which guarantee valid typed parameters at \$0 cost.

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

*   **Cost & Quota**: Template/chip reads and writes incur \$0 Gemini API cost and never decrement `assistant_usage/{uid}`; `assistant_usage/{uid}` remains reserved strictly for `super_user` `gemini-2.5-flash` calls.
*   **Security**: `assistantChat`, `assistantConfirm`, and `assistantClearThread` remain enforced `super_user`-only on the backend; template writes execute through existing authenticated, App Check-protected `onCall` endpoints (`decrementMedication`, `createReminder`, `deleteMedication`, `deleteReminders`).
*   **UI & Accessibility**: Built exclusively with Vuetify (`v-fab`, `v-menu`, `v-chip`, `v-list`, `v-text-field`, `v-card`) and Vuetify CSS theme variables for light/dark mode parity.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `front/app/types/assistant.ts` (Modify)
*   **Type / Scope**: Frontend Assistant Types
*   **Proposed Changes**: Add `AssistantTemplateId = 'expiring' | 'reminders' | 'updateStock' | 'createReminder' | 'deleteMedication'`, `AssistantMessageSource = 'local' | 'cloud'`, optional `source?: AssistantMessageSource` on `AssistantMessage`, and `localAction?: { storeAction: 'decrementPills' | 'incrementPills' | 'createReminder' | 'deletePills'; payload: Record<string, unknown> }` on `AssistantActionPreview`.
*   **Rationale**: Distinguishes \$0 local template messages/actions from Firestore-persisted `super_user` AI messages.

#### 2. `front/app/store/assistant.ts` (Modify)
*   **Type / Scope**: Frontend Assistant Pinia Store
*   **Proposed Changes**:
    *   Keep VueFire `useCollection` subscription gated to `userStore.isSuperUser` (returns empty for `normal` users with zero Firestore reads).
    *   Add `localMessages = ref<AssistantMessage[]>([])` and expose merged `allMessages` sorted by `createdAt`.
    *   Add `executeReadTemplate(templateId, params, locale)` reading directly from `useMedicationsStore().medications` and `useReminderStore().reminders`.
    *   Add `proposeWriteTemplate(templateId, params, locale)` appending a local `AssistantMessage` with `actionPreview` (`status: 'pending'`).
    *   Update `confirmAction(messageId, action)` so local messages execute via `useMedicationsStore` / `useReminderStore` (`decrementPills`, `incrementPills`, `deletePills`, `createReminder`) and update `actionPreview.status` (`'consumed'` / `'cancelled'` / `'failed'`), while cloud messages continue calling `assistantConfirm`.
    *   Update `clearThread()` to clear `localMessages` for all users and call `assistantClearThread` only when `userStore.isSuperUser`.
*   **Rationale**: Delivers \$0 reads and authenticated writes using existing Pinia store actions without altering backend confirmation security.

#### 3. `front/app/components/molecules/assistant/AssistantTemplateBuilder.vue` (Create)
*   **Type / Scope**: Frontend Vuetify Mad-Libs Component
*   **Proposed Changes**: Build `<script setup lang="ts">` component rendering:
    *   4 starter `<v-chip>`s (`Check expiring`, `Update stock`, `Set reminder`, `Delete`).
    *   Inline sentence template for the active intent with clickable `<v-chip>` slots backed by Vuetify `<v-menu :close-on-content-click="false">`:
        *   Medication selector (`useMedicationsStore().medications` with optional search filter).
        *   Quantity / Days selector (preset `<v-chip>`s + `<v-text-field type="number">`).
        *   Date / Time selector (preset `<v-chip>`s + `<v-text-field type="date" / "time">`).
        *   Reminder status selector (`pending` / `done` / `all`).
    *   Submit `<v-btn color="primary">` enabled when all required slots are filled, emitting the structured template execution/proposal event.
*   **Rationale**: Eliminates free-text parsing errors and guarantees typed parameters using Vuetify components exclusively.

#### 4. `front/app/components/molecules/assistant/AssistantChat.vue` (Modify)
*   **Type / Scope**: Frontend Chat Modal UI
*   **Proposed Changes**:
    *   Render `assistantStore.allMessages` instead of `assistantStore.messages`.
    *   Include `<AssistantTemplateBuilder>` in the empty state and collapsible quick-action bar so both `normal` and `super_user` accounts can launch templates at any time.
    *   Gate the free-text `<v-textarea>` + send `<v-btn>` behind `v-if="userStore.isSuperUser"`.
*   **Rationale**: Gives all users a complete \$0 guided experience while preserving free-text Gemini chat for `super_user` accounts.

#### 5. `front/app/layouts/default.vue` (Modify)
*   **Type / Scope**: Frontend Floating Assistant Trigger
*   **Proposed Changes**: Change `v-if="userStore.isSuperUser"` on the assistant `<v-fab>` and `<v-menu>`/`<v-dialog>` wrapper to `v-if="userStore.user"`.
*   **Rationale**: Exposes the \$0 template assistant modal to all authenticated users while keeping `super_user` AI gated.

#### 6. `front/app/locales/en.json` & `front/app/locales/fr.json` (Modify)
*   **Type / Scope**: Bilingual Localization
*   **Proposed Changes**: Add `assistant.templates.*` EN/FR keys for the 4 starter chips, sentence template segments, slot placeholders, presets (`Today`, `Tomorrow`, `box(es)`, `pills`), and local read/write result messages.
*   **Rationale**: Maintains 100% EN/FR parity (`i18n-parity.spec.ts`).

#### 7. `back/src/application/usecases/assistant/handle-assistant-message.ts` (Modify)
*   **Type / Scope**: Backend Telemetry
*   **Proposed Changes**: Include `resolutionPath: 'gemini_fallback'` in `HandleAssistantMessage` turn completion logs.
*   **Rationale**: Explicitly identifies Gemini-backed turns in Cloud Logging.

#### 8. `front/tests/store/assistant.spec.ts` (Modify)
*   **Type / Scope**: Frontend Vitest Tests
*   **Proposed Changes**: Add unit tests for `executeReadTemplate` (expiring meds, reminders), `proposeWriteTemplate` + `confirmAction` for local writes, `clearThread` for `normal` vs `super_user`, and `allMessages` merging.
*   **Rationale**: Verifies the \$0 client-side template engine and two-tier gating offline.

### Verification Plan

*   **TypeScript Checks**: `yarn --cwd front typecheck` (`vue-tsc --noEmit`) and `yarn --cwd back typecheck`.
*   **Builds**: `yarn --cwd front build` and `yarn --cwd back build`.
*   **Linting**: ESLint on all modified frontend and backend files.
*   **Unit Tests**: `vitest run` (including `assistant.spec.ts` and `i18n-parity.spec.ts`) and `jest src/application/usecases/assistant/assistant.spec.ts`.

--------------------------------------------------------------------------------

*Drafted with EGM*
