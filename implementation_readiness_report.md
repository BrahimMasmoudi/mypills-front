# Stage 9: Implementation Readiness Report — Hybrid Zero/Low-Cost Assistant

* **Target:** `docs/designs/hybrid-zero-cost-assistant.md` (DetailedRange: lines 138–207)
* **Reviewers:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`

---

## Codebase Details Audit Findings

1. **[Blocker] Non-existent method `useReminderStore().createReminder`** (L144, L154 vs `front/app/store/reminder.ts` L52–70, L138–148):
   - `useReminderStore` exposes `createSchedule(payload: CreateReminderRequest)` (requiring `{ sicknessName, medication, startDate, endDate, doses, timezone }`), NOT `createReminder`.

2. **[Major] `useAssistantStore` `useCollection` subscription is NOT currently gated to `userStore.isSuperUser`** (L150 vs `front/app/store/assistant.ts` L19–29):
   - `messagesQuery` is only gated on `userStore.user?.uid`, not `userStore.isSuperUser`. Saying "Keep" risks omitting the guard and triggering Firestore reads for `normal` users.

3. **[Major] `useMedicationsStore` write actions require full `Medication` objects** (L144, L154 vs `front/app/store/medications.ts` L90–120):
   - `incrementPills(medication: Medication, amount)`, `decrementPills(medication: Medication, amount)`, and `deletePills(medication: Medication)` take a full `Medication` object as their first parameter.

4. **[Nit] `AssistantChat.vue` missing `useUserStore`, `examplePrompts` gating, and additional `messages` references** (L173–175):
   - `AssistantChat.vue` does not import `useUserStore`; `assistantStore.messages` is also used in `latestAssistantMessageId` (L202) and the scroll `watch` (L237); `examplePrompts` should be gated for `normal` users.
