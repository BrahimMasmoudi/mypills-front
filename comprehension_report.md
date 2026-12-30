# Stage 6: Comprehension Test Report — Hybrid Zero/Low-Cost Assistant

* **Target:** `docs/designs/hybrid-zero-cost-assistant.md` (FeatureRange: 1–137, DetailedRange: 138–207)
* **Reviewer:** `egm-comprehension`

---

## What this proposes

This document proposes extending the MyPills floating assistant modal into a two-tier hybrid experience so that all authenticated users (`normal` and `super_user`) can use it without incurring per-user LLM or extra Firestore read costs. All authenticated users will gain access to 4 bilingual (EN/FR) intent-starter `<v-chip>`s that open a Vuetify "Mad-Libs" sentence template builder (`AssistantTemplateBuilder.vue`) with inline `<v-menu>` slot selectors. Read-only template queries will execute client-side against already-hydrated Pinia stores (`useMedicationsStore` and `useReminderStore`) and append local chat bubbles at $0 cost, while write templates will render a local `AssistantActionCard` confirmation step that invokes existing authenticated store actions / `onCall` endpoints upon confirmation. Free-text natural language input routed to `gemini-2.5-flash` (`assistantChat`) and `assistant_usage/{uid}` quota consumption will remain gated strictly to `super_user` accounts.

## How the existing system works, per this document

Currently, the floating assistant trigger (`<v-fab>` in `front/app/layouts/default.vue`) and modal (`AssistantChat.vue`) are gated behind `userStore.isSuperUser`, meaning `normal` authenticated users cannot open the assistant at all. Every interaction in the modal routes through `gemini-2.5-flash` (`AssistantAiGateway`) via backend `onCall` functions (`assistantChat`, `assistantConfirm`, `assistantClearThread`), which consumes `assistant_usage/{uid}` quota and persists messages in Firestore under `users/{uid}/assistantThreads/default/messages` (subscribed via VueFire). Meanwhile, medication and reminder data are already hydrated client-side in `useMedicationsStore` and `useReminderStore`, and authenticated mutations (`decrementPills`/`incrementPills`, `createReminder`, `deletePills`, `deleteReminders`) already exist as App Check-protected `onCall` endpoints.

---

### Findings

1. **[Major]** Store method names & signatures conflict between Technical Plan (`runExpiringTemplate`, `runRemindersTemplate`, `proposeLocalWrite`, `confirmLocalAction`) and Detailed Implementation Plan (`executeReadTemplate`, `proposeWriteTemplate`, `confirmAction`).
2. **[Major]** Starter chips (4) vs. `AssistantTemplateId` (5, including `'reminders'`) mismatch; unclear how `'reminders'` is triggered and whether `Delete` covers `deleteReminders`.
3. **[Major]** Inconsistent action/endpoint names (`decrementPills`/`deletePills` vs `decrementMedication`/`deleteMedication`; `deleteReminders` omitted from `localAction.storeAction`).
4. **[Major]** `Update stock` lacks an operation direction slot (`take`/`add`) and box-to-pill conversion explanation.
5. **[Major]** Unspecified sentence templates and required/optional slots per template.
6. **[Major]** `resolutionPath: 'template'` in `HandleAssistantMessage` (L104) contradicts client-only template execution.
7. **[Nit]** `actionPreview.status` `'cancelled'` handling and `allMessages` timestamp sorting (`Timestamp` vs `Date`) unspecified.
8. **[Nit]** Undefined inline terms (`AssistantAiGateway`, `assistant_usage/{uid}`, `i18n-parity.spec.ts`) and unintroduced "collapsible quick-action bar" (L174).
