# MyPills Conversational AI Assistant

*   **Author:** BrahimMasmoudi
*   **Status:** Proposed
*   **Date:** 2026-12-17

--------------------------------------------------------------------------------

## Overview

MyPills currently manages medication inventory and reminders through separate Vuetify forms and pages. This design introduces a bilingual (English and French) conversational assistant inside the Nuxt 4 application, backed by Firebase Cloud Functions in `europe-west3` using the existing `@google/genai` (`gemini-2.5-flash`) integration. The assistant lets users query and update their medication stock and reminders using natural language, with explicit preview and confirmation before any write operation. Access is initially gated to `super_user` accounts on both frontend and backend, with prerequisite security fixes to `firestore.rules` and reminder ownership checks.

## The Problem

1.  **Multi-Step Form Friction**: Performing compound or multi-field tasks (such as adding a medication with box count, pills per box, and expiry date, or checking what expires next month and setting a reminder) requires navigating across multiple screens and forms.
2.  **Unbounded AI Cost Risk**: Opening a multi-turn LLM chat without strict token, history, and daily request limits can multiply Gemini API costs—especially when `gemini-2.5-flash` defaults to thinking tokens and multi-step tool calls re-send context on every hop.
3.  **Existing Authorization Gaps**: `firestore.rules` currently allows any authenticated user to read and write every document in Firestore (`/{document=**}`), allowing any user to self-assign `role: 'super_user'` on `users/{uid}` or access another user's records. Additionally, `FirestoreReminderRepositoryAdapter` and reminder entry points (`update-reminders.ts`, `delete-reminders.ts`, `update-reminder-time.ts`) do not verify `userId === auth.uid` on reminder updates and deletions.

## Goals

*   **Natural-Language Inventory & Reminder Management**: Enable `super_user` accounts to query medications and reminders, and to propose creates, updates, quantity adjustments, and deletions in English or French.
*   **Safe Write Confirmation**: Require explicit user confirmation via a structured preview card backed by a single-use, 10-minute server-side confirmation state on the assistant message before any medication or reminder write executes.
*   **Strict Cost & Context Bounds**: Bound per-user AI spend with `thinkingBudget: 0`, `maxOutputTokens: 1024`, a 1,500-character input cap, a deterministic sliding window (last 10 messages or 4,000 characters, whichever is reached first), max 4 tool iterations per turn, max 25 items per read-tool response, and a separate daily quota of 30 messages/day per user (`assistant_usage/{uid}`).
*   **Access & Ownership Hardening**: Tighten `firestore.rules` to enforce per-user document ownership and block client writes to `users/{uid}`, `ai_usage`, `assistant_usage`, and assistant messages; enforce `userId === auth.uid` in reminder operations and `super_user` checks server-side.
*   **Zero-Payload Server Logging**: Keep chat message bodies, prompts, and medication/reminder details out of Cloud Function logs, logging only non-PII structural telemetry.
*   **Local Emulator & Automated Test Coverage**: Run automated unit and Firebase Emulator integration tests offline with a mocked AI gateway, while keeping staging and production Gemini keys separated by environment.

## Non-Goals

*   **Medical Advice or Dosage Recommendations**: Symptom analysis and medication recommendations remain strictly separated in `/advisor` (`getMedicationAdvice`).
*   **Excluded Features**: `fetchTunisianMedication` (external drug lookup) and `generateSharedLink` (document sharing) are excluded from assistant tools.
*   **Single-Tap Replacement**: The assistant is not meant to replace fast single-tap actions in the existing Vuetify UI.
*   **Multi-Thread Management**: Naming, switching, or managing multiple chat threads is out of scope for v1 (one active persisted thread per user with a "Clear chat" action).
*   **Compound Multi-Write Turns**: Executing multiple distinct write mutations in a single confirmation card is out of scope for v1 (one write proposal per turn; multi-item deletes target one batch).
*   **New AI Frameworks or Package Managers**: Do not introduce Firebase Genkit, a second paid AI provider, or `pnpm` (retain `yarn` and `@google/genai` behind a minimal gateway interface for testability).
*   **Production Deployment**: Do not deploy to production Firebase without explicit authorization.

## Open Questions

None. All scoping, quota, TTL, thread-model, and local-testing questions were resolved during brainstorming and design review.

## Critical User Journeys (CUJs)

### CUJ 1: Read-Only Inventory or Reminder Query

*   **Given**: An authenticated `super_user` opens `/assistant` in English or French.
*   **When**: The user asks `"Which medications expire next month?"` or `"Quels sont mes rappels actifs ?"`.
*   **Then**: The backend verifies `super_user` role and daily quota, executes the read-only tool scoped to `auth.uid`, and returns a localized answer without requiring confirmation.

### CUJ 2: Multi-Parameter Write with Clarification and Confirmation

*   **Given**: An authenticated `super_user` has `Doliprane` in their inventory.
*   **When**: The user sends `"Remind me to take Doliprane tomorrow"`, missing the time.
*   **Then**: The assistant asks for the missing time; once provided, the backend validates parameters with Zod, stores a pending 10-minute confirmation payload directly on the persisted assistant message, and the UI renders an action preview card with Confirm and Cancel buttons. Clicking Confirm executes the write once via a two-phase lock (`pending -> executing -> consumed`) and displays the result; duplicate clicks return the idempotent result without duplicating the reminder.

### CUJ 3: Out-of-Scope or Unauthorized Request

*   **Given**: Either a non-`super_user` attempts to call the assistant endpoint, or a `super_user` asks for medical advice (`"What should I take for a headache?"`) or excluded features (`"Share my prescription"`).
*   **When**: The request reaches the backend.
*   **Then**: Non-`super_user` requests are rejected with `permission-denied`; out-of-scope requests are refused with a localized message in the user's language because excluded tools are never registered, redirecting the user to `/advisor` or the relevant app screen.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### High-Level Architecture & Data Flow

The assistant follows the repository's existing hexagonal architecture on the backend (`domain` -> `application/usecases` -> `infrastructure/adapters` -> `infrastructure/entry-points`) and Pinia + VueFire + Vuetify on the frontend.

```mermaid
sequenceDiagram
    participant UI as Nuxt 4 Chat UI (Pinia + Vuetify)
    participant ChatFn as assistantChat (onCall, europe-west3)
    participant ConfirmFn as assistantConfirm (onCall, europe-west3)
    participant Gemini as @google/genai (gemini-2.5-flash)
    participant FS as Firestore (User-Scoped + Server-Only)

    UI->>ChatFn: sendMessage(message, locale) [Auth + AppCheck]
    ChatFn->>FS: Verify users/{uid}.role == 'super_user'
    ChatFn->>FS: Acquire per-user thread lock + reserve quota in assistant_usage/{uid} (30/day)
    ChatFn->>FS: Load bounded sliding window (last 10 msgs / 4,000 chars)
    ChatFn->>Gemini: generateContent(history, tools, thinkingBudget=0)
    alt Read-only tool(s)
        Gemini-->>ChatFn: functionCall (e.g. getExpiringMedications)
        ChatFn->>FS: Execute read tool scoped to auth.uid (max 25 items)
        ChatFn->>Gemini: Return projected tool result (max 4 hops)
        Gemini-->>ChatFn: Final localized answer (EN/FR)
    else Write tool proposed
        Gemini-->>ChatFn: functionCall (e.g. createReminder)
        ChatFn->>ChatFn: Validate args with Zod + verify ownership + snapshot preconditions
        ChatFn->>FS: Persist assistant message with pending actionPreview (10m TTL)
        ChatFn-->>UI: Return messageId + actionPreview
    end
    ChatFn->>FS: Persist user & assistant messages in users/{uid}/assistantThreads/default/messages
    Note over ChatFn,FS: Release quota if Gemini fails (AI_PROVIDER_ERROR)

    opt User clicks Confirm on Preview Card
        UI->>ConfirmFn: confirmAction(messageId, 'confirm') [Auth + AppCheck]
        ConfirmFn->>FS: Tx: verify uid/pending/TTL, transition pending -> executing
        ConfirmFn->>FS: Verify preconditions + execute existing domain usecase
        ConfirmFn->>FS: Update message actionPreview to consumed (or failed)
        ConfirmFn-->>UI: Return idempotent result
    end
```

### Backend Components (`back/`)

1.  **Prerequisite Security & Ownership Hardening**:
    *   **`firestore.rules`**: Replace the global `/{document=**}` wildcard with explicit rules:
        *   `users/{uid}`: owner read (`request.auth.uid == uid`); all client writes denied (`allow write: if false;`, written server-side by `saveUser` and `saveUserToken`).
        *   `users/{uid}/documents/{docId}`: owner read, create, delete (`request.auth.uid == uid`).
        *   `users/{uid}/assistantThreads/{threadId}`: owner read (`request.auth.uid == uid`); all client writes denied.
        *   `users/{uid}/assistantThreads/{threadId}/messages/{msgId}`: owner read (`request.auth.uid == uid`); all client writes denied.
        *   `medications/{medId}`: owner read (`resource.data.uid == request.auth.uid`); all client writes denied (updated `front/app/store/medications.ts` query from `where('email', '==', ...)` to `where('uid', '==', ...)` to match).
        *   `reminders/{remId}`: owner read (`resource.data.userId == request.auth.uid`); all client writes denied.
        *   `ai_usage/{uid}` and `assistant_usage/{uid}`: owner read (`request.auth.uid == uid`); all client writes denied (preserves `useMedicationsStore` `hasReachedLimit` listener).
        *   `sharedLinks/{linkId}`: deny all client reads and writes (read/validated via `validateSharedLink` Cloud Function).
    *   **`ReminderRepository` & `FirestoreReminderRepositoryAdapter` & Callers**: Add `userId` ownership verification (`doc.data().userId === userId`) to `updateRemindersStatus`, `updateReminderTime`, and `delete`, update callers (`UpdateRemindersStatus`, `DeleteReminders`, `update-reminders.ts`, `update-reminder-time.ts`), and add `listByUserId(userId: string)` for `getReminders`.
    *   **`FirestoreUserRepositoryAdapter`**: Add `getUserRole(uid): Promise<UserRole>` (defaulting missing `role` to `'normal'`).

2.  **AI Gateway & Cost Controls**:
    *   Define a minimal `AssistantAiGateway` port in `back/src/domain/gateway/` for test mocking, implemented by `GoogleAiAssistantAdapter` using `@google/genai` (`gemini-2.5-flash`).
    *   Configure `thinkingConfig: { thinkingBudget: 0 }`, `maxOutputTokens: 1024`, `temperature: 0.1`, and a `15000` ms per-call timeout.
    *   Pass JSON Schema function declarations derived from Zod schemas (via Zod's `z.toJSONSchema` or a small schema helper).
    *   Cap user input at `1500` characters, cap the tool-calling loop at 4 iterations per turn, and bound history sent to Gemini to the last 10 messages or 4,000 characters of message `text` (whichever is reached first).
    *   Parameterize `FirestoreUsageRepositoryAdapter` by collection name (`'assistant_usage'` with 30/day UTC limit) and add a `releaseUsage(uid)` method to refund quota on `AI_PROVIDER_ERROR` / timeout so retries do not burn daily quota.
    *   Serialize concurrent `assistantChat` requests per user via a short-lived `inFlightUntil` lock on `users/{uid}/assistantThreads/default`.

3.  **Centralized Tool Registry & Two-Phase Confirmation**:
    *   Add `zod` (`^4.0.0`) to `back/package.json` for strict tool input schemas and runtime validation.
    *   Register **only** inventory and reminder tools in `AssistantToolRegistry`:
        *   **Read-only** (execute immediately, capped at 25 projected items + `truncated` flag): `searchMedications`, `getMedicationDetails`, `getInventory`, `getExpiringMedications`, `getReminders`.
        *   **Write** (validate with Zod, verify ownership and snapshot preconditions, return `actionPreview` to store on the assistant message): `addMedication`, `updateMedication`, `deleteMedication`, `updateMedicationQuantity`, `createReminder`, `updateReminder`, `deleteReminder`.
    *   If Gemini emits multiple `functionCalls` in one turn, read-only calls execute in order; on the first write call, the loop stops and returns a single `actionPreview` for confirmation (v1 supports one write proposal per turn; `deleteMedication` / `deleteReminder` accept `ids: string[]` for batch delete previews).
    *   **Confirmation Endpoint (`assistantConfirm`)**: Accepts `{ messageId, action: 'confirm' | 'cancel' }`. Runs a Firestore transaction on `users/{uid}/assistantThreads/default/messages/{messageId}` verifying `actionPreview.status === 'pending'` and `expiresAt > now`, transitioning `status` to `'executing'` (for `'confirm'`) or `'cancelled'` (for `'cancel'`). On `'confirm'`, verifies preconditions (returning `TOKEN_CONFLICT` if the target entity was modified/deleted), executes the existing domain usecase, and updates `actionPreview.status` to `'consumed'` with `result` (or `'failed'` on error). Replays of `'consumed'` return the stored `result` idempotently; concurrent `'executing'` calls return `TOKEN_CONFLICT`.

4.  **Cloud Function Entry Points (`europe-west3`, `enforceAppCheck: true`)**:
    *   `assistantChat`: `{ message: string, locale: 'en' | 'fr' }` -> `{ messageId: string, assistantMessage: AssistantMessage }`.
    *   `assistantConfirm`: `{ messageId: string, action: 'confirm' | 'cancel' }` -> `{ status: 'consumed' | 'cancelled', result?: Record<string, unknown> }`.
    *   `assistantClearThread`: `{}` -> `{ deletedCount: number }` (paginated batch delete in chunks of 500).
    *   Check `process.env.ASSISTANT_ENABLED !== 'false'` as a server-side kill switch.
    *   **Zero-Payload Logging**: Use `firebase-functions/logger` logging only `{ requestId, uid, threadId, locale, model, latencyMs, tokenUsage, toolName, zodErrorCode, finishReason, confirmationOutcome }`—never prompt text, chat messages, or medication/reminder data. Map `AssistantErrorCode` to `HttpsError` with `details: { code: AssistantErrorCode }`.

### Frontend Components (`front/`)

1.  **Store (`front/app/store/assistant.ts`)**:
    *   Pinia store subscribing via VueFire (`useCollection`) to `users/{uid}/assistantThreads/default/messages` with `orderBy('createdAt', 'asc')` and `limitToLast(50)`.
    *   Passes `useI18n().locale.value` (`'en' | 'fr'`) to `assistantChat`; handles loading state, error banner with retry of last failed message, `confirmAction(messageId)`, `cancelAction(messageId)`, and `clearThread()`.
2.  **Pages & UI (`front/app/pages/assistant/index.vue` & `front/app/components/molecules/assistant/`)**:
    *   Dedicated route `/assistant` gated by `definePageMeta({ middleware: 'super-user' })` (`front/app/middleware/super-user.ts` checking `userStore.isSuperUser`) and hidden from `NavigationDrawer.vue` / `BottomDrawer.vue` for non-`super_user` accounts.
    *   Reuses existing MyPills Vuetify components and theme (`v-card`, `v-chip`, `v-textarea`, `v-btn`, `v-alert`, `v-progress-linear`) without adding new UI frameworks.
    *   **Action Preview Cards** render strictly from server-validated `actionPreview` fields (never LLM prose) with Confirm / Cancel buttons and `pending` / `executing` / `consumed` / `cancelled` / `expired` / `failed` states (client timer marks expired UI state at `expiresAt`).
3.  **i18n (`front/app/locales/en.json`, `fr.json`)**:
    *   Add `assistant.*` keys mapping all backend `AssistantErrorCode` values, UI labels, empty-state examples, and out-of-scope redirect hints in both English and French.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Firebase Genkit Framework

*   **Pros**: Built-in flow tracing UI, unified tool/prompt abstractions, and multi-provider plugin ecosystem.
*   **Cons**: Adds new dependencies, abstraction layers, and configuration overhead on top of `@google/genai` (`^1.46.0`), which is already installed and tested in `GoogleAiConnector`.
*   **Reason for Rejection**: Introducing Genkit adds unnecessary dependency surface and maintenance overhead when `@google/genai` behind a minimal `AssistantAiGateway` interface already satisfies tool calling and test mocking.

### Alternative B: Ephemeral Client-Only Chat History

*   **Pros**: Zero new Firestore collections, rules, or indexes for chat messages; no persistence lifecycle to manage.
*   **Cons**: Refreshing the browser or switching devices loses the active conversation and any pending confirmation context.
*   **Reason for Rejection**: Persisted user-scoped Firestore chat threads are required for continuity across reloads, mitigated by limiting v1 to a single active thread with bounded `limitToLast(50)` VueFire queries and a "Clear chat" button.

### Alternative C: Deterministic Regex / Command Parser

*   **Pros**: Zero LLM token cost and sub-millisecond parsing latency.
*   **Cons**: Brittle on natural phrasing, relative dates, ambiguous medication names, and bilingual (`en`/`fr`) variations.
*   **Reason for Rejection**: Natural-language flexibility across English and French requires `@google/genai` tool calling, while deterministic Zod validation and `assistantConfirm` handle write safety.

### Alternative D: Separate `assistant_confirmations` Collection with Single-Transaction Delegation

*   **Pros**: Keeps confirmation records isolated from chat message documents.
*   **Cons**: Creates dual-document synchronization bugs between `assistant_confirmations` and thread messages, leaves orphaned tokens on thread clear, and cannot execute existing non-transactional domain usecases inside a single Firestore transaction without rewriting every repository.
*   **Reason for Rejection**: Storing `actionPreview` directly on the server-written assistant message with a two-phase `pending -> executing -> consumed` lock eliminates dual-document sync and preserves existing domain usecases without invasive refactoring.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy**:
    *   All assistant `onCall` functions require `region: 'europe-west3'`, `enforceAppCheck: true`, Firebase Auth (`auth.uid`), and server-side `users/{uid}.role === 'super_user'`.
    *   `firestore.rules` enforces per-user ownership and blocks client writes to `users/{uid}`, `ai_usage`, `assistant_usage`, `sharedLinks`, and `assistantThreads`.
    *   Cloud Function logs emit only non-PII structural telemetry (`requestId`, `uid`, `threadId`, `locale`, `model`, `latencyMs`, `tokenUsage`, `toolName`, `zodErrorCode`, `finishReason`, `confirmationOutcome`).
*   **Performance & Latency**:
    *   `gemini-2.5-flash` is configured with `thinkingBudget: 0`, `maxOutputTokens: 1024`, `15000` ms timeout, and max 4 tool-loop iterations per turn.
    *   History sent to Gemini is bounded to the last 10 messages or 4,000 characters of `text`, whichever is reached first.
*   **Rollout & Rollback**:
    *   Feature is gated by `users/{uid}.role === 'super_user'` and can be disabled server-side via `ASSISTANT_ENABLED=false` without redeploying the frontend.
    *   `firestore.rules` and `ReminderRepository` ownership fixes are validated against the Firebase Emulator Suite before any staging deployment.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `firestore.rules` & `firestore.indexes.json` (Modify)
*   **Type / Scope**: Firestore Security Rules & Indexes
*   **Proposed Changes**:
    *   Replace `/{document=**}` wildcard with explicit rules: `users/{uid}` (owner read, client write denied), `users/{uid}/documents/{docId}` (owner read/create/delete), `users/{uid}/assistantThreads/{threadId}` & `messages/{msgId}` (owner read, client write denied), `medications/{medId}` (owner read via `resource.data.uid == request.auth.uid`, client write denied), `reminders/{remId}` (owner read via `resource.data.userId == request.auth.uid`, client write denied), `ai_usage/{uid}` & `assistant_usage/{uid}` (owner read, client write denied), `sharedLinks/{linkId}` (all client access denied).
    *   Update `firestore.indexes.json` to add composite index for `medications` (`uid` ASC, `createdAt` DESC) matching the updated `medications.ts` store query.
*   **Rationale**: Eliminates privilege escalation (`super_user` self-assignment) and cross-user data access while keeping existing `medications` and `ai_usage` VueFire listeners functional.

#### 2. `front/app/store/medications.ts` (Modify)
*   **Type / Scope**: Frontend Medications Store Query Alignment
*   **Proposed Changes**: Update `initMedications()` query from `where('email', '==', user.email)` to `where('uid', '==', user.uid)`.
*   **Rationale**: Aligns client query with `resource.data.uid == request.auth.uid` in `firestore.rules`.

#### 3. `back/package.json` (Modify)
*   **Type / Scope**: Backend Dependencies
*   **Proposed Changes**: Add `zod` (`^4.0.0`) to `dependencies` using `yarn add zod` in `back/`.
*   **Rationale**: Provides strict runtime schema validation and JSON Schema generation (`z.toJSONSchema`) for assistant tools.

#### 4. `back/src/domain/entities/assistant.ts` (Create)
*   **Type / Scope**: Backend Domain Entities
*   **Proposed Changes**: Define types for:
    *   `AssistantLocale = 'en' | 'fr'`
    *   `AssistantErrorCode = 'PERMISSION_DENIED' | 'QUOTA_EXCEEDED' | 'TOKEN_EXPIRED' | 'TOKEN_CONFLICT' | 'VALIDATION_ERROR' | 'AI_PROVIDER_ERROR' | 'BACKEND_ERROR' | 'FEATURE_DISABLED'`
    *   `AssistantActionPreview`: `{ actionType, summary, args, targetIds?: string[], preconditions?: { updatedAt?: string; exists?: boolean }[], status: 'pending' | 'executing' | 'consumed' | 'cancelled' | 'expired' | 'failed', expiresAt: number, result?: Record<string, unknown> }`
    *   `AssistantMessage`: `{ id, role: 'user' | 'assistant', text, locale, schemaVersion: 1, createdAt: Date, actionPreview?: AssistantActionPreview, errorCode?: AssistantErrorCode }`
*   **Rationale**: Decouples persisted UI/domain state from `@google/genai` SDK types and eliminates dual-document confirmation state.

#### 5. `back/src/domain/gateway/assistant-ai-gateway.ts` & `back/src/domain/repositories/assistant/assistant-thread-repository.ts` (Create)
*   **Type / Scope**: Backend Domain Ports
*   **Proposed Changes**:
    *   `AssistantAiGateway`: `generateTurn(input: { systemInstruction: string; messages: AiTurnMessage[]; tools: Record<string, unknown>[]; locale: AssistantLocale }): Promise<{ text?: string; functionCalls?: { name: string; args: Record<string, unknown> }[]; usageMetadata?: { promptTokens: number; candidatesTokens: number; totalTokens: number }; finishReason?: string }>`.
    *   `AssistantThreadRepository`: `acquireLock(uid, ttlMs)`, `releaseLock(uid)`, `loadSlidingWindow(uid, maxMessages, maxChars)`, `saveTurnMessages(uid, userMsg, assistantMsg)`, `transitionActionStatus(uid, messageId, fromStatus, toStatus, result?)`, `clearThread(uid)`.
*   **Rationale**: Enables offline unit testing with a mocked AI gateway and follows the repository's hexagonal port pattern.

#### 6. `back/src/domain/repositories/user/user-repository.ts` & `back/src/infrastructure/adapters/user/firestore-user-repository-adapter.ts` (Modify)
*   **Type / Scope**: Backend User Repository
*   **Proposed Changes**: Add `getUserRole(userId: string): Promise<'normal' | 'super_user'>` (defaulting missing/undefined to `'normal'`).
*   **Rationale**: Enables server-side `super_user` enforcement in assistant Cloud Functions.

#### 7. `back/src/domain/repositories/reminder/reminder-repository.ts`, `back/src/infrastructure/adapters/reminder/FirestoreReminderRepositoryAdapter.ts`, `back/src/application/usecases/reminder/update-reminders-status.ts`, `delete-reminders.ts`, `back/src/infrastructure/entry-points/reminder/update-reminders.ts`, `delete-reminders.ts`, `update-reminder-time.ts` (Modify)
*   **Type / Scope**: Backend Reminder Ownership & List Support
*   **Proposed Changes**:
    *   Add `userId: string` verification (`doc.data().userId === userId`) to `updateRemindersStatus`, `updateReminderTime`, and `delete` in `ReminderRepository` and `FirestoreReminderRepositoryAdapter`, updating `UpdateRemindersStatus`, `DeleteReminders`, `update-reminders.ts` (add missing `request.auth?.uid` check), `delete-reminders.ts` (add missing `request.auth?.uid` check), and `update-reminder-time.ts` (pass `request.auth.uid`).
    *   Add `listByUserId(userId: string): Promise<Reminder[]>` to `ReminderRepository` and `FirestoreReminderRepositoryAdapter`.
*   **Rationale**: Closes cross-user reminder mutation gaps and provides the read path needed by `getReminders`.

#### 8. `back/src/domain/gateway/usage-gateway.ts` & `back/src/infrastructure/adapters/persistence/firestore-usage-repository-adapter.ts` (Modify)
*   **Type / Scope**: Backend Rate Limiting
*   **Proposed Changes**: Allow `FirestoreUsageRepositoryAdapter` to target a configurable collection name (`'ai_usage'` default, `'assistant_usage'` for assistant), add `releaseUsage(uid: string): Promise<void>` for compensating refunds on `AI_PROVIDER_ERROR`, and emit `logger.warn` (`uid`, `feature`, `limit`, `resetDateUtc`) on quota exhaustion.
*   **Rationale**: Isolates the assistant's 30/day quota from `getMedicationAdvice`'s 5/day quota and prevents transient AI failures from burning user quota.

#### 9. `back/src/infrastructure/adapters/external/google-ai-assistant-adapter.ts` (Create)
*   **Type / Scope**: Backend AI Provider Adapter
*   **Proposed Changes**: Implement `AssistantAiGateway` using `@google/genai` (`gemini-2.5-flash`) with `thinkingConfig: { thinkingBudget: 0 }`, `maxOutputTokens: 1024`, `temperature: 0.1`, `15000` ms timeout, bilingual system instruction, and JSON Schema `functionDeclarations` generated via `z.toJSONSchema`. Note that `getMedicationAdvice` uses `GoogleAIAdvisorAdapter` wrapping `GoogleAiConnector` and remains untouched.
*   **Rationale**: Supports multi-turn tool calling and token telemetry without altering `GoogleAiConnector`.

#### 10. `back/src/infrastructure/adapters/persistence/firestore-assistant-thread-adapter.ts` (Create)
*   **Type / Scope**: Backend Firestore Persistence Adapter
*   **Proposed Changes**: Implement `AssistantThreadRepository` storing messages in `users/{uid}/assistantThreads/default/messages`, thread lock (`inFlightUntil`) on `users/{uid}/assistantThreads/default`, sliding window (last 10 messages or 4,000 chars of `text`, whichever is reached first), atomic `transitionActionStatus` via `runTransaction`, and paginated batch delete (500 docs/batch) in `clearThread`.
*   **Rationale**: Persists user-scoped chat history and manages single-use write confirmation state without a separate confirmations collection.

#### 11. `back/src/application/usecases/assistant/tool-registry.ts` (Create)
*   **Type / Scope**: Backend Tool Registry & Validation
*   **Proposed Changes**: Define Zod input schemas, ownership checks, and handlers delegating to existing medication/reminder usecases/repositories:
    *   **Read-only** (capped at 25 projected items + `truncated`):
        *   `searchMedications({ query })` -> `[{ medicationId, name, quantity, numberOfBoxes, unit, expiryDate, expired }]`
        *   `getMedicationDetails({ medicationId })` -> `{ medicationId, name, quantity, numberOfBoxes, unitsPerBox, unit, expiryDate, expired, bareCode }`
        *   `getInventory({ includeExpired? })` -> `[{ medicationId, name, quantity, numberOfBoxes, unit, expiryDate, expired }]`
        *   `getExpiringMedications({ withinDays })` -> `[{ medicationId, name, expiryDate, numberOfBoxes, quantity }]`
        *   `getReminders({ status? })` -> `[{ reminderId, medName, sicknessName, quantity, unit, scheduledTime, status }]`
    *   **Write** (preview + preconditions snapshot):
        *   `addMedication({ name, numberOfBoxes, unitsPerBox, expiryDate, unit? })`
        *   `updateMedication({ medicationId, name?, expiryDate?, numberOfBoxes?, unitsPerBox? })`
        *   `deleteMedication({ medicationIds: string[] })`
        *   `updateMedicationQuantity({ medicationId, deltaBoxes?, deltaUnits? })`
        *   `createReminder({ medicationId, sicknessName, scheduledTime, quantity })`
        *   `updateReminder({ reminderId, scheduledTime?, status? })`
        *   `deleteReminder({ reminderIds: string[] })`
*   **Rationale**: Centralizes tool schemas, prevents arbitrary endpoint execution, and reuses existing business logic.

#### 12. `back/src/application/usecases/assistant/handle-assistant-message.ts`, `confirm-assistant-action.ts`, `clear-assistant-thread.ts` (Create)
*   **Type / Scope**: Backend Application Usecases
*   **Proposed Changes**:
    *   `HandleAssistantMessage`: Checks `ASSISTANT_ENABLED !== 'false'`, `getUserRole(uid) === 'super_user'`, validates `message.length <= 1500`, acquires per-user thread lock, reserves `assistant_usage/{uid}` (30/day), loads sliding window, runs tool-calling loop (max 4 iterations, stopping on first write call), persists user + assistant messages (with `actionPreview` if write), refunds quota on `AI_PROVIDER_ERROR`, releases lock, and logs non-PII telemetry via `firebase-functions/logger`.
    *   `ConfirmAssistantAction`: Verifies `super_user`, runs Firestore transaction transitioning `actionPreview.status` `pending -> executing` (or `cancelled`), verifies preconditions (returning `TOKEN_CONFLICT` on drift), executes the domain usecase, and updates `actionPreview.status` to `consumed` (with `result`) or `failed`.
    *   `ClearAssistantThread`: Verifies `super_user` and executes paginated batch deletion of `users/{uid}/assistantThreads/default/messages`.
*   **Rationale**: Separates orchestration from Cloud Function entry-point transport.

#### 13. `back/src/infrastructure/entry-points/assistant/index.ts` & `back/src/infrastructure/entry-points/https-functions.ts` (Create / Modify)
*   **Type / Scope**: Cloud Function Entry Points
*   **Proposed Changes**: Export `assistantChat`, `assistantConfirm`, and `assistantClearThread` with `{ region: 'europe-west3', enforceAppCheck: true }`, mapping `AssistantErrorCode` to `HttpsError` codes (`PERMISSION_DENIED` -> `permission-denied`, `QUOTA_EXCEEDED` -> `resource-exhausted`, `VALIDATION_ERROR` -> `invalid-argument`, `TOKEN_EXPIRED`/`TOKEN_CONFLICT` -> `failed-precondition`, `AI_PROVIDER_ERROR`/`BACKEND_ERROR` -> `internal`, `FEATURE_DISABLED` -> `unavailable`) with `details: { code }`. Register in `https-functions.ts`.
*   **Rationale**: Exposes authenticated, App Check-protected endpoints matching existing deployment conventions.

#### 14. `front/app/types/assistant.ts`, `front/app/store/assistant.ts`, `front/app/middleware/super-user.ts` (Create)
*   **Type / Scope**: Frontend Types, Store & Route Guard
*   **Proposed Changes**: Define TypeScript types matching backend entities; create `useAssistantStore` subscribing to `users/{uid}/assistantThreads/default/messages` (`orderBy('createdAt', 'asc')`, `limitToLast(50)`), passing `locale` from `useI18n().locale.value`; create `super-user.ts` route middleware redirecting non-`super_user` accounts to `/`.
*   **Rationale**: Matches existing Pinia + VueFire store patterns and enforces route-level gating.

#### 15. `front/app/components/molecules/assistant/AssistantChat.vue`, `AssistantActionCard.vue`, `front/app/pages/assistant/index.vue` (Create)
*   **Type / Scope**: Frontend Vuetify UI & Page
*   **Proposed Changes**: Build `<script setup lang="ts">` Vuetify chat interface with user/assistant message bubbles, empty state with EN/FR example commands, loading indicator, error banner with retry, "Clear chat" button, and `AssistantActionCard` rendering strictly from server-validated `actionPreview` with Confirm / Cancel buttons and `pending`/`executing`/`consumed`/`cancelled`/`expired`/`failed` states. Apply `definePageMeta({ middleware: 'super-user' })`.
*   **Rationale**: Reuses existing MyPills Vuetify components and theme without adding new UI frameworks.

#### 16. `front/app/components/layout/NavigationDrawer.vue`, `front/app/components/layout/BottomDrawer.vue`, `front/app/locales/en.json`, `front/app/locales/fr.json` (Modify)
*   **Type / Scope**: Navigation & Bilingual Localization
*   **Proposed Changes**: Add `/assistant` navigation item (`mdi-creation` or `mdi-robot-outline`) gated by `userStore.isSuperUser` next to `/advisor` in both drawers, and add `assistant.*` EN/FR translations for UI labels, example prompts, error codes, and out-of-scope redirects.
*   **Rationale**: Exposes the assistant to `super_user` accounts in both languages.

#### 17. Backend & Frontend Tests (Create)
*   **Type / Scope**: Unit & Firebase Emulator Tests
*   **Proposed Changes**:
    *   `back/src/application/usecases/assistant/*.spec.ts` and `back/src/infrastructure/adapters/persistence/*.spec.ts`: Unit + Firebase Emulator Suite tests (with mocked `AssistantAiGateway` and emulator App Check test mode) covering medication CRUD, quantity updates, reminder CRUD, missing info clarification, ambiguous medication selection, invalid Zod arguments, unauthorized/non-`super_user` calls, cross-user access attempts, duplicate confirmation clicks, expired tokens, TOCTOU conflicts, AI provider failures + quota refund, and `firestore.rules` enforcement.
    *   `front/tests/store/assistant.spec.ts`: Vitest unit tests for `useAssistantStore` state transitions, confirmation/cancel, and error retry.
*   **Rationale**: Covers the listed unit and emulator test cases offline using a mocked AI gateway without calling the Gemini API.

### Verification Plan

*   **TypeScript Checks**: `yarn --cwd back typecheck` and `yarn --cwd front typecheck`.
*   **Builds**: `yarn --cwd back build` and `yarn --cwd front build`.
*   **Linting**: `yarn --cwd back lint` and `yarn --cwd front lint`.
*   **Unit & Emulator Tests**: `yarn --cwd back test` (unit tests; emulator tests via `firebase emulators:exec --only firestore,auth "yarn --cwd back test"`) and `yarn --cwd front test`.
*   **Live/Staging**: No production deployment during development; staging verification only after explicit user authorization.

--------------------------------------------------------------------------------

*Drafted with EGM*
