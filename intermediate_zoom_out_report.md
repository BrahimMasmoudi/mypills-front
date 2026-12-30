# Stage 8: Intermediate Zoom Out Report — Hybrid Zero/Low-Cost Assistant

* **Target:** `docs/designs/hybrid-zero-cost-assistant.md` (lines 1–207)
* **Inputs:** `zoom_out_report.md`, `comprehension_report.md`, `critic_report.md`
* **Reviewer:** `egm-zoom-out`

---

### Findings

1. **[Blocker] Reinventing Existing CRUD Dialogs in a Chat-Stream Mad-Libs UI** (L21–22, L90–96, L158–168)
   - `default.vue` already provides a global `<v-speed-dial>` FAB for `Add Medication`, `Create Reminder`, and `Scan Document`. Scope `$0` assistant templates to fast client-side read lookups + quick stock adjustments, or route complex writes to existing dialogs.

2. **[Major] Unnecessary Double-Confirmation Ceremony (`AssistantActionCard`) for Deterministic Templates** (L44–49, L70–71, L87–88, L153–154)
   - Execute non-destructive deterministic writes directly on Submit, reserving confirmation only for destructive `Delete`.

3. **[Major] Mismatched & Unverified Pinia Store Contracts** (L22, L81–88, L144, L150–156)
   - Missing hydration guard (`initMedications()` / `initReminders()`) when modal opens from any route.
   - `useReminderStore` exposes `createSchedule(CreateReminderRequest)` and `deleteReminders(ReminderGroup)`, not `createReminder`.
   - `useAssistantStore.messagesQuery` is not currently gated by `userStore.isSuperUser`—must add `isSuperUser` guard.

4. **[Major] Ephemeral `localMessages` + Persisted Firestore `messages` Merge Complexity** (L83, L151, L155)
   - Merging in-memory `localMessages` with Firestore `useCollection` causes template turns to vanish on reload while Gemini turns persist. Persist local messages in `localStorage` (keyed by `uid`, cleared on sign-out) or keep template results in a separate stateless panel.

5. **[Major] Internal Spec Contradictions & Dead-Code Backend Telemetry** (L21, L85–88, L104, L144, L152–154, L190)
   - 4 starter chips vs 5 `AssistantTemplateId`s; conflicting store method names; missing `deleteReminders` in `localAction.storeAction`; dead-code `resolutionPath: 'template'` in `HandleAssistantMessage`.

6. **[Nit] Altitude Drops** (L92–95, L142–197).
