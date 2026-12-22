# Stage 5: Initial Zoom Out Review — Hybrid Zero/Low-Cost Assistant

* **Target:** `docs/designs/hybrid-zero-cost-assistant.md` (lines 1–207)
* **Reviewers:** `egm-zoom-out`, `egm-inventive-catalyst`

---

## Zoom-Out Architect Findings

1. **[Major] Unnecessary Double-Confirmation Ceremony for Deterministic Templates**
   - `AssistantActionCard` exists because free-text Gemini output is probabilistic. In a Mad-Libs UI where the user explicitly selects slots and clicks Submit, wrapping every write in a synthetic `AssistantActionPreview` forces a second Confirm click. Execute non-destructive template writes directly on Submit (keeping confirmation only for destructive `Delete`).

2. **[Major] Reinventing Existing CRUD Dialogs as a Chat-Stream Mad-Libs UI**
   - `front/app/layouts/default.vue` already has a global `<v-speed-dial>` FAB for `Add Medication`, `Create Reminder`, and `Scan Document`.

3. **[Major] Underspecified / Mismatched Pinia Store Contracts (`createReminder` vs `createSchedule`)**
   - `front/app/store/reminder.ts` exposes `createSchedule(payload: CreateReminderRequest)` (requiring `sicknessName`, `medication`, `startDate`, `endDate`, `doses`, `timezone`) and `deleteReminders(reminderGroup: ReminderGroup)`, not `createReminder`.

4. **[Major] Ephemeral `localMessages` + Persisted Firestore `messages` Merge Complexity & Ungated `messagesQuery`**
   - `messagesQuery` in `front/app/store/assistant.ts` is not currently gated by `userStore.isSuperUser`—it subscribes whenever `userStore.user?.uid` is set.

5. **[Nit] Redundant Backend Telemetry Change (`resolutionPath: 'gemini_fallback'`)** & **Premature Implementation Details**.

---

## Inventive Catalyst Findings

1. **[Major] Volatile `localMessages` vs. Browser-Local Persistence (`localStorage` keyed by `uid`, cleared on sign-out)** to keep `$0` Firestore cost while preserving reload continuity.
2. **[Major] Missing `ensureHydrated()` Guard** on `useMedicationsStore` and `useReminderStore` when opening the global modal from any route.
3. **[Nit] Imperative Template Methods vs. Declarative Template Registry** (`templateId` -> `mode`, `slots`, `execute`).
4. **[Nit] Dead-Code `'template'` Telemetry in `HandleAssistantMessage`** (should be `'gemini_fallback'` only, or client-side Firebase Analytics).
