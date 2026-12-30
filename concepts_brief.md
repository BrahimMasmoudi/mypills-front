# MyPills Zero/Low-Cost Hybrid Assistant

* **Author:** BrahimMasmoudi
* **Date:** 2026-12-17

## Overview

A two-tier model for the MyPills floating assistant modal that keeps AI costs at \$0 for general users while preserving natural-language `gemini-2.5-flash` capabilities for `super_user` accounts. General users interact through localized (EN/FR) fill-in-the-blank sentence templates ("Mad-Libs" style with inline Vuetify menu chips) and client-side reads against hydrated Pinia/VueFire stores, while `super_user` accounts additionally get the free-text AI input.

## Analysis

Seven Goldfish review lenses and iterative refinement surfaced the following architecture and trade-offs:

1. **Inline Fill-in-the-Blank Sentence Templates vs. Free-Text Regex**:
   * **Why Free-Text Regex Fails**: Hand-rolled EN/FR regexes rot quickly, break on typos/accents, and create dead-end errors when non-`super_user` accounts cannot fall back to Gemini.
   * **Resolution (Intent Starters + Mad-Libs Slot Filling)**:
     1. At the start of the chat, show 4 intent-starter chips (`Check expiring`, `Update stock`, `Set reminder`, `Delete`).
     2. Tapping an intent loads a localized sentence template with clickable `[slot ▼]` chips backed by Vuetify `<v-menu>` popovers:
        * **Medication slot**: populated from `useMedicationsStore().medications`.
        * **Quantity / Window slot**: quick presets (`1`, `2`, `3`, `1 box` / `7 days`, `30 days`) plus a custom number input inside the menu.
        * **Date / Time slot**: quick presets (`Today`, `Tomorrow`, `08:00`, `09:00`, `20:00`) plus a custom date/time input inside the menu.
     3. Once all slots are filled, reads execute client-side against Pinia stores (\$0), while writes render an `AssistantActionCard` (`Confirm` / `Cancel`) that invokes the existing authenticated `onCall` endpoints.
   * **Boundary / Counter-Argument**: Multi-field creation (like adding a brand-new medication with 5+ fields) should stay in the existing Vuetify `+` dialogs rather than turning sentence templates into cramped forms.

2. **True \$0 Reads via Client-Side Pinia/VueFire Stores**:
   * Routing deterministic read queries through Cloud Functions still bills Function invocations and Firestore reads.
   * **Resolution**: Read-only template queries run client-side against already-hydrated `useMedicationsStore` and `useReminderStore` (\$0 Gemini, \$0 extra Firestore reads). Write templates produce a structured `AssistantActionPreview` card and execute through the existing authenticated `onCall` / `assistantConfirm` endpoints.

3. **Two-Tier Access Split (`normal` vs. `super_user`)**:
   * **`normal` users** (if enabled for everyone): Floating assistant button opens the modal with \$0 Mad-Libs sentence templates and quick-action chips—no free-text AI input, eliminating unexpected Gemini bills and "I didn't understand" dead ends.
   * **`super_user` accounts**: Same \$0 Mad-Libs templates **plus** the free-text natural-language input backed by `gemini-2.5-flash` (`AssistantAiGateway`), keeping `assistant_usage/{uid}` strictly for Gemini calls.

4. **Mutation Safety & Observability**:
   * All write templates require explicit 1-tap confirmation on `AssistantActionPreview` before mutating Firestore.
   * Log `resolutionPath` (`'template' | 'chip' | 'gemini_fallback'`) without PII so usage and deflection are measurable.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * 3–4 bilingual (EN/FR) interactive fill-in-the-blank sentence templates with inline Vuetify menu chips for high-frequency stock, expiry, and reminder tasks.
  * Client-side execution for read-only template queries against hydrated Pinia stores.
  * Confirmation card (`AssistantActionPreview`) for all template-generated writes.
  * Strict server-side `super_user` gating on `assistantChat` (Gemini fallback), while optionally exposing the \$0 template mode to all users.

* **Out-of-Scope Non-Goals:**
  * Free-text EN/FR regex/NLP parser for non-`super_user` accounts.
  * Replacing existing 5-field Vuetify creation forms (`CreateMedicationDialog`) with sentence templates.
  * Self-hosted models (Ollama/vLLM) or multi-gigabyte browser models (WebLLM).

## Alternatives Weighed

* **Free-Text Deterministic EN/FR Regex Parser**: Rejected because regex rules are brittle across accents, typos, and conjugations, and recreate a shadow CLI for CRUD.
* **Free-Tier Gemini Key for All Users**: Rejected due to shared RPM/RPD limits and Google free-tier data-usage terms on medication data.
* **Self-Hosted Open Model / WebLLM**: Rejected due to fixed hosting costs (Firebase Hosting/Functions only) and multi-gigabyte mobile download sizes.

## Key Decisions & Staging for Next Steps

* **Template Scope**: Limit Mad-Libs templates to 3–4 high-frequency actions (stock adjustment, reminder creation, expiring meds, active reminders).
* **Read vs. Write Split**: Reads run client-side against Pinia/VueFire stores; writes generate an `AssistantActionPreview` requiring 1-tap confirmation.
* **Two-Tier Gate**: Template/chip mode can be enabled for all users at \$0 AI cost; free-text Gemini chat remains `super_user`-only on both UI and Cloud Functions.
