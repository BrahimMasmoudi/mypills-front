# Stage 7: Critic Review Report — Hybrid Zero/Low-Cost Assistant

* **Target:** `docs/designs/hybrid-zero-cost-assistant.md` (FeatureRange: lines 1–137; Style also checked lines 138–207)
* **Reviewers:** `egm-design`, `egm-structural`, `egm-style`

---

## Design Critic Findings

1. **[Major]** Endpoint/action naming mismatches (`decrementPills` vs `decrementMedication`) & missing `Update stock` direction slot (`take` vs `add`).
2. **[Major]** Unmapped `runRemindersTemplate` starter chip & missing Reminder selector/entity-type slot for `Delete`.
3. **[Major]** Dead-code backend telemetry (`resolutionPath: 'template'`) in `HandleAssistantMessage`.
4. **[Major]** Unverified store hydration assumption on global modal entry in `default.vue`.
5. **[Major]** `localMessages` context split for `super_user` & `assistantClearThread` clearing `localMessages`.
6. **[Major]** Missing submission lock (`'submitting'`/`'executing'`) & `'cancelled'` state in `confirmLocalAction`.
7. **[Nit]** Mobile `<v-menu>` clipping & ARIA semantics in `AssistantTemplateBuilder.vue`.

---

## Structural & Consistency Findings

1. **[Major]** Inconsistent `onCall` endpoint / store action names across L48, L71, L88, L133.
2. **[Major]** Unmapped `runRemindersTemplate` executor vs. 4 starter chips.
3. **[Major]** Backend telemetry `resolutionPath: 'template'` contradicts client-only template execution.
4. **[Nit]** Unquoted Mermaid labels with `/` and `<br/>` (L67–72).
5. **[Nit]** Backslash-escaped `\$0` in prose and missing full path `front/app/locales/fr.json` on L98.

---

## Style & Copy Findings

1. **[Major]** Terminology/symbol inconsistency (`useAssistantStore` methods between L85–88 and L152–154).
2. **[Major]** Imprecise endpoint vs. store action naming (`decrementPills` vs `decrementMedication`; missing `deleteReminders` in `localAction.storeAction`).
3. **[Major]** Uncalibrated `resolutionPath: 'template'` claim (L104 vs L190).
4. **[Major]** Uncalibrated absolute claims (`"guarantee valid typed parameters"`, `"Maintains 100% EN/FR parity"`, `"Verifies ... offline"`).
5. **[Nit]** Colloquial `"Mad-Libs"`, promotional `"complete $0 guided experience"`, `"exclusively"` phrasing, starter chip vs template ID count, and `\$0` escaping.
