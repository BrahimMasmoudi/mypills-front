# Unified UI Motion & Transition System

*   **Author:** BrahimMasmoudi
*   **Status:** Approved
*   **Date:** 2026-12-22

--------------------------------------------------------------------------------

## Overview

`mypills-front` is a Nuxt 4 and Vuetify 3 medication tracking web application used on both desktop and mobile. Today, list mutations, loading states, theme switches, and language switches happen abruptly or use uncoordinated timings (`0.2s` hover rules in `front/app/components/atoms/Pill.vue`, `0.2s` root view transitions in `front/app/assets/scss/main.scss`, and instant swaps in `OrganismsPills`, `ThemeSwitcher`, and `LanguageMenu`).

This design introduces an accessible motion layer drawing from `Jakubantalik/transitions.dev` (centralized CSS custom properties and `prefers-reduced-motion` guards) and the project's `frontend-design` skill (`.github/skills/SKILL.md`). It covers four user-facing transitions delivered step by step, starting with adding and removing pill cards.

## The Problem

1. **Abrupt list changes**: When a user adds or removes a medication in `MoleculesPills` (`front/app/components/molecules/Pills.vue`), cards appear or vanish instantly and neighboring cards snap into new grid positions without spatial continuity.
2. **Single-frame loading-to-content swap**: `OrganismsPills` (`front/app/components/organisms/Pills.vue`) swaps `MoleculesMedicationsSkeletonLoader` (`front/app/components/molecules/medications/SkeletonLoader.vue`) for the search, tabs, and pill grid in one frame, and the skeleton grid breakpoints (`md="4" lg="3"`) do not match the pill grid (`md="3"`).
3. **Instant theme and language swaps**: `ThemeSwitcher` (`front/app/components/molecules/ThemeSwitcher.vue`) switches between light and dark mode instantaneously (with an async Vuetify `theme.change` watcher), and `LanguageMenu` (`front/app/components/molecules/LanguageMenu.vue`) swaps text in place without visual continuity.
4. **Uncoordinated global View Transitions**: `front/nuxt.config.ts` already enables `experimental.viewTransition: true` with a global `0.2s` root rule in `main.scss`. Adding whole-screen theme or language View Transitions without scoping will collide with route transitions and lack `prefers-reduced-motion` guards.

## Goals

*   **Shared motion foundation**: Define CSS custom properties for durations and easings plus a single `@media (prefers-reduced-motion: reduce)` rule in `main.scss`, reuse `@vueuse/core`'s `usePreferredReducedMotion()`, and scope `html[data-vt="..."]` attributes so custom View Transitions do not collide with route transitions.
*   **Step 1 — Pill card add/remove & actions**: Animate pill card insertion, removal, and neighbor reflow in `MoleculesPills` (supporting both a baseline scale+fade and an optional new-card highlight + scroll-into-view toggle for comparison), without triggering animations on initial load, search, sort, or tab switches; then add quantity-change pulse feedback in `AtomsPill`.
*   **Step 2 — Loading-to-card crossfade**: Replace the instant `v-if="medicationLoading"` swap in `OrganismsPills` with a scoped Vue `<Transition name="pills-fade" mode="out-in">` crossfade and align `SkeletonLoader.vue` grid breakpoints (`cols="6" md="3"`).
*   **Step 3 — Night/day circular reveal**: Expand a circular View Transition from the clicked `ThemeSwitcher` button coordinates (or button center on keyboard activation) across the whole screen, with an instant fallback when unsupported or under `prefers-reduced-motion`.
*   **Step 4 — Language switch crossfade**: Run a whole-screen View Transition crossfade in `LanguageMenu` while preserving component state and waiting for `<v-menu>` to finish closing before snapshot capture.

## Non-Goals

*   **Heavy motion framework**: No standalone JS motion library or centralized orchestration engine beyond CSS custom properties and a small View Transition helper (avoiding unnecessary abstraction).
*   **Per-card skeleton-to-card morphing**: No 1:1 DOM or `view-transition-name` morphing between the 8 hardcoded skeleton cards in `SkeletonLoader.vue` and `0..N` dynamic `AtomsPill` cards.
*   **Filter/sort/initial-load grid animations**: No `<TransitionGroup>` enter/leave/move animations during initial Firestore hydration, search keystrokes, sorting, or tab switching.
*   **Global Vuetify override**: No blanket replacement of Vuetify's internal dialog or menu transitions beyond aligning key timings where needed.

## Critical User Journeys (CUJs)

### CUJ 1: Adding or Removing a Pill Card (Step 1)

*   **Given**: The user is on the medications page with an existing list of pill cards in `MoleculesPills` (desktop 4-column or mobile 2-column grid).
*   **When**: The user adds a new medication or deletes an existing pill card.
*   **Then**: The added or removed card animates via scale+fade (with optional new-card highlight and scroll-into-view), neighboring cards slide into their updated grid slots without collapsing width, and leaving cards set `pointer-events: none` so neighboring cards stay clickable. Under `prefers-reduced-motion: reduce`, changes resolve without spatial animation or smooth scrolling.

### CUJ 2: Initial Load to Medication List (Step 2)

*   **Given**: The medications store is loading (`medicationLoading === true`) and `OrganismsPills` displays `MoleculesMedicationsSkeletonLoader`.
*   **When**: Firestore data finishes loading (`medicationLoading === false`).
*   **Then**: The skeleton view fades out and the loaded pill grid (or empty state) fades in (`mode="out-in"`) without triggering per-card "add" animations.

### CUJ 3: Toggling Night / Day Mode (Step 3)

*   **Given**: The user clicks or activates `ThemeSwitcher` via pointer or keyboard.
*   **When**: The color mode switches between `light` and `dark` (updating both `@nuxtjs/color-mode` and Vuetify's theme).
*   **Then**: Where `document.startViewTransition` is supported and `prefers-reduced-motion` is not `reduce`, a circular reveal expands from the click point (or button center) across the whole screen without mismatched light/dark Vuetify surfaces; otherwise the theme switches immediately.

### CUJ 4: Switching Language (Step 4)

*   **Given**: The user opens `LanguageMenu` and selects English or French.
*   **When**: `switchLocale` updates `vue-i18n` in place (skipping if the selected locale is already active).
*   **Then**: The `<v-menu>` closes completely before snapshot capture, a whole-screen crossfade updates visible labels while keeping scroll position and open component state intact, and unsupported or reduced-motion environments switch immediately.

## Technical Plan (Architecture)

### 1. Shared Motion Foundation & View Transition Helper

*   **CSS custom properties (`main.scss`)**: Define `--motion-duration-fast` (`160ms`), `--motion-duration-base` (`240ms`), `--motion-duration-reveal` (`420ms`), and `--motion-ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`) on `:root`.
*   **Reduced-motion guard**: Set `--motion-duration-*` tokens to `0.01ms` and disable `::view-transition-*(root)` animations under `@media (prefers-reduced-motion: reduce)`, paired with `usePreferredReducedMotion()` (from `@vueuse/core`) in JS so `document.startViewTransition` and `scrollIntoView({ behavior: 'smooth' })` are bypassed when reduced motion is active.
*   **View Transition scoping & concurrency (`front/app/utils/motion.ts`)**: Keep the existing `0.2s` root rule in `main.scss` for Nuxt route navigations, and route custom View Transitions through a small pure helper that tracks the active `ViewTransition` instance, sets `html[data-vt="theme" | "locale"]`, catches `AbortError` on `ready`/`finished`, and deletes `data-vt` only if the settling transition still owns it.

```mermaid
flowchart TD
    A["User Action"] --> B{"Type of Transition"}
    B -->|"Pill Add / Remove"| C["MoleculesPills TransitionGroup"]
    B -->|"Loading -> List"| D["OrganismsPills Transition mode='out-in'"]
    B -->|"Night / Day Toggle"| E["ThemeSwitcher -> motion helper (data-vt='theme')"]
    B -->|"Language Switch"| F["LanguageMenu after-leave -> motion helper (data-vt='locale')"]
    C --> G["main.scss CSS tokens + usePreferredReducedMotion"]
    D --> G
    E -->|"Supported & motion allowed"| H["Circular clip-path from click/button center"]
    E -->|"Unsupported or reduced motion"| I["Instant theme.change() + colorMode"]
    F -->|"Supported & motion allowed"| J["Whole-screen opacity crossfade"]
    F -->|"Unsupported or reduced motion"| K["Instant vue-i18n locale swap"]
```

### 2. Step 1: Pill Card Add/Remove & Actions (`MoleculesPills`, `AtomsPill`, `OrganismsPills`, `medications` store)

*   **Grid wrapper & leaving-card lock**: Replace `<v-row>` in `MoleculesPills` with a `position-relative` `<TransitionGroup>` wrapper so `<v-col>` items are direct children and leaving offsets resolve against the grid container. Lock leaving `<v-col>` dimensions and set `pointer-events: none` in `@before-leave`, and clear inline styles in `@after-leave` and `@leave-cancelled`.
*   **Suppression without `Tabs.vue` coupling**: Because `MoleculesMedicationsTabs` already mounts separate `MoleculesPills` instances per `<v-window-item>`, switching tabs does not mutate an active list. Pass a single `suppressTransitions: boolean` prop from `OrganismsPills` (enabled during `searchQuery`, `sortBy`, and `sortOrder` updates and reset after DOM flush).
*   **Variant comparison**: Support the baseline subtle scale+fade enter/exit (`AtomsPill`'s hover lift remains isolated on the inner card) alongside an optional `highlightNew` prop in `MoleculesPills` / `AtomsPill` driven by `lastCreatedMedicationId` in `useMedicationsStore` (cleared by the active view after animation/timeout) and `scrollIntoView({ block: 'nearest' })`.
*   **In-card action feedback**: Pulse the quantity counter in `AtomsPill` when `medication.quantity` changes, and disable pointer events while deletion is in flight (using existing `loadingAction` spinners for increment, decrement, rename, and delete).

### 3. Step 2: Loading-to-Card Crossfade (`OrganismsPills`, `SkeletonLoader.vue`)

*   **Scoped Vue Transition**: Wrap the `v-if="medicationLoading"` / `v-else` boundary in `OrganismsPills` with `<Transition name="pills-fade" mode="out-in">` driven by `--motion-duration-fast` (instead of `<v-fade-transition>`, which hardcodes `0.3s` and ignores CSS tokens).
*   **Breakpoint alignment**: Update `SkeletonLoader.vue` columns to `cols="6" md="3"` so the skeleton grid matches `MoleculesPills`.

### 4. Step 3: Circular View Transition Reveal (`ThemeSwitcher`)

*   **Origin & radius**: Compute the reveal origin from pointer `(clientX, clientY)` or the button's bounding-box center on keyboard activation (`(0, 0)`), and compute the maximum corner distance via `computeRevealOrigin` in `motion.ts`.
*   **Synchronous Vuetify theme flush**: Remove the async `watch` lag by calling `theme.change(nextMode)` and updating `colorMode.preference` + `await nextTick()` together inside `startViewTransition`, then animate `::view-transition-new(root)` with WAAPI `clipPath` using the resolved `--motion-duration-reveal` duration.

### 5. Step 4: Whole-Screen Language Crossfade (`LanguageMenu`)

*   **Menu close synchronization**: Guard against re-selecting the active locale (`newLocale === locale.value`), close `<v-menu>`, and wait for Vuetify's `@after-leave` event before invoking `startViewTransition` so the closing dropdown does not appear in the old snapshot.
*   **In-place i18n update**: Run `langStore.switchLocale(newLocale)` + `await nextTick()` inside `startViewTransition` with `data-vt="locale"`.

## Alternatives Considered

### Alternative A: Per-Card Skeleton-to-Pill Morphing (`view-transition-name` / FLIP)

*   **Pros**: Creates a direct visual link between individual skeleton placeholders and loaded medication cards.
*   **Cons**: `SkeletonLoader.vue` renders 8 hardcoded cards with `md="4" lg="3"` breakpoints and wraps the entire search/tabs shell, whereas `MoleculesPills` renders `0..N` variable-height `AtomsPill` cards at `cols="6" md="3"`. When counts or heights differ, 1:1 morphing causes layout jumps and duplicate `view-transition-name` browser errors.
*   **Reason for Rejection**: Author chose a container-level `mode="out-in"` crossfade with aligned skeleton breakpoints to avoid layout jumps and DOM coupling.

### Alternative B: Centralized JS Motion Component Library

*   **Pros**: Exposes reusable Vue wrapper components and a full token registry across the entire app.
*   **Cons**: Adds an extra abstraction layer and indirection for four localized interactions.
*   **Reason for Rejection**: Author chose CSS custom properties in `main.scss` plus one small `motion.ts` View Transition helper to avoid unnecessary abstraction.

### Alternative C: Keyed Page/App Remount for Language Switching

*   **Pros**: Reuses Nuxt's built-in page transition mechanism when `locale` changes without custom `startViewTransition` code.
*   **Cons**: Unmounts and remounts the entire component tree, destroying local UI state such as open dialogs, form inputs, active tabs, and scroll position.
*   **Reason for Rejection**: `vue-i18n` already updates text reactively in place; wrapping the in-place update in `document.startViewTransition` preserves all component state.

### Alternative D: Dropping the Language Switch View Transition

*   **Pros**: Zero compositor overhead and no need to coordinate `<v-menu>` closing before snapshot capture.
*   **Cons**: Leaves language switching as an abrupt text swap compared to the rest of the motion updates.
*   **Reason for Rejection**: Author chose to keep the whole-screen View Transition crossfade for consistent visual feedback across both theme and language controls.

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `front/app/assets/scss/main.scss` (Modify)

*   **Type / Scope**: Global Stylesheet / Motion Tokens & Reduced-Motion Guard
*   **Proposed Changes**: Add `--motion-duration-fast` (`160ms`), `--motion-duration-base` (`240ms`), `--motion-duration-reveal` (`420ms`), and `--motion-ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`) on `:root`. Add `@media (prefers-reduced-motion: reduce)` setting tokens to `0.01ms` and disabling `::view-transition-*(root)` animations. Scope `html[data-vt="theme"]` (`animation: none; mix-blend-mode: normal;`) and `html[data-vt="locale"]` (`animation-duration: var(--motion-duration-fast)`) without altering the existing `0.2s` Nuxt route transition rule. Add `.pills-fade-enter-active` / `.pills-fade-leave-active` opacity rules using `--motion-duration-fast`.
*   **Rationale**: Provides a single source of truth for transition timings, reduced-motion accessibility, and View Transition scoping.

#### 2. `front/app/utils/motion.ts` (Create)

*   **Type / Scope**: TypeScript Utility / View Transition & Reveal Geometry Helper
*   **Proposed Changes**: Export `runScopedViewTransition(type: 'theme' | 'locale', reducedMotion: boolean, update: () => Promise<void> | void, onReady?: (transition: ViewTransition) => void)` that tracks the active `ViewTransition` instance, sets/cleans `document.documentElement.dataset.vt` only if still owned by the settling transition, and catches `AbortError` on `ready`/`finished`. Export `computeRevealCircle(event: MouseEvent | undefined, element: HTMLElement | null)` returning `{ x, y, maxRadius }` using `Math.hypot` and `getBoundingClientRect()` fallback, plus `readCssDurationMs(varName: string, fallbackMs: number)` for WAAPI.
*   **Rationale**: Prevents rapid-click `data-vt` races and `AbortError` rejections while keeping pure geometry/scoping logic testable in Vitest's Node environment.

#### 3. `front/app/store/medications.ts` (Modify)

*   **Type / Scope**: Pinia Store / Created-Card Tracking (Slice 1)
*   **Proposed Changes**: Expose a transient `lastCreatedMedicationId = ref<string | null>(null)` and `clearLastCreatedMedicationId()`. In `createMedication(medication)`, set `lastCreatedMedicationId` from `(result.data as { medicationId?: string })?.medicationId ?? medication.medicationId` on success.
*   **Rationale**: Enables optional highlight + scroll-into-view comparison without false triggers on initial Firestore hydration or filtering.

#### 4. `front/app/components/molecules/Pills.vue` (Modify)

*   **Type / Scope**: Vue Component / Pill Grid `<TransitionGroup>` (Slice 1)
*   **Proposed Changes**: Replace `<v-row>` with `<TransitionGroup tag="div" :name="suppressTransitions ? '' : 'pill-grid'" class="v-row position-relative d-flex align-stretch justify-start mt-0 px-1">` with `@before-leave` (locking `width`, `height`, `left`, `top`, `position: absolute`, `pointer-events: none`), `@after-leave`, and `@leave-cancelled` inline-style cleanup. Accept props `suppressTransitions?: boolean` and `highlightNew?: boolean` (default `false` for baseline subtle scale+fade). When `highlightNew` is true and `lastCreatedMedicationId` matches a card in this list, call `scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' })` after `nextTick()` and clear the ID after the highlight duration.
*   **Rationale**: Prevents flex-width collapse and `offsetParent` bugs during card removal, avoids filter thrashing, and lets the user compare both Slice 1 variants cleanly.

#### 5. `front/app/components/atoms/Pill.vue` (Modify)

*   **Type / Scope**: Vue Component / Card Highlight & Action Feedback (Slice 1)
*   **Proposed Changes**: Keep `.pill-card:hover` isolated on the inner `<v-card>` using `--motion-duration-fast`. Accept optional `isHighlighted?: boolean` prop to apply a brief primary outline pulse class (skipped when `usePreferredReducedMotion()` is `'reduce'`). Add a transient scale/opacity pulse class on the quantity counter when `medication.quantity` changes, and set `pointer-events: none` while deletion is in flight.
*   **Rationale**: Isolates card hover/feedback from `<TransitionGroup>` wrapper transforms and provides clear visual feedback for pill actions.

#### 6. `front/app/components/organisms/Pills.vue` (Modify)

*   **Type / Scope**: Vue Component / Loading Crossfade & Search/Sort Suppression (Slices 1 & 2)
*   **Proposed Changes**: Wrap the `v-if="medicationLoading"` / `v-else` boundary in `<Transition name="pills-fade" mode="out-in">`. Maintain `suppressGridTransitions` ref set to `true` when `searchQuery`, `sortBy`, or `sortOrder` changes and reset after `nextTick()` + `requestAnimationFrame()`, passing it through `MoleculesMedicationsTabs` (or directly as a prop) to `MoleculesPills`.
*   **Rationale**: Eliminates the abrupt loading-to-content snap using CSS tokens and prevents `<TransitionGroup>` thrashing during live search/sort.

#### 7. `front/app/components/molecules/medications/Tabs.vue` (Modify)

*   **Type / Scope**: Vue Component / Prop Passthrough (Slice 1)
*   **Proposed Changes**: Forward `suppressTransitions?: boolean` and `highlightNew?: boolean` props from `OrganismsPills` to `MoleculesPills` (no tab-switch suppression logic needed since each `<v-window-item>` mounts its own `MoleculesPills` instance).
*   **Rationale**: Minimal passthrough without cross-component tab-state coupling.

#### 8. `front/app/components/molecules/medications/SkeletonLoader.vue` (Modify)

*   **Type / Scope**: Vue Component / Grid Breakpoint Alignment (Slice 2)
*   **Proposed Changes**: Align `<v-col>` breakpoints from `cols="6" sm="6" md="4" lg="3"` to `cols="6" md="3"` so the skeleton grid matches `MoleculesPills.vue`.
*   **Rationale**: Reduces visual layout jump when `OrganismsPills.vue` crossfades from skeletons to real pill cards.

#### 9. `front/app/components/molecules/ThemeSwitcher.vue` (Modify)

*   **Type / Scope**: Vue Component / Circular View Transition Reveal (Slice 3)
*   **Proposed Changes**: Update `@click="toggleColorMode($event)"` and bind a template `ref` on `<v-btn>`. Use `usePreferredReducedMotion()` and `runScopedViewTransition('theme', ...)` with `computeRevealCircle(event, btnEl)`. Inside the transition update callback, set `colorMode.preference = nextMode`, call `theme.change(nextMode)`, and `await nextTick()` (keep initial theme sync via `onMounted` rather than an async `watch` that races with `startViewTransition`). In `onReady`, animate `::view-transition-new(root)` with `document.documentElement.animate({ clipPath: [...] }, { duration: readCssDurationMs('--motion-duration-reveal', 420), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' })`.
*   **Rationale**: Produces a whole-screen circular reveal from the clicked button without torn Vuetify surfaces, keyboard `(0,0)` bugs, or rapid-click `data-vt` races.

#### 10. `front/app/components/molecules/LanguageMenu.vue` (Modify)

*   **Type / Scope**: Vue Component / Whole-Screen Language Crossfade (Slice 4)
*   **Proposed Changes**: Bind `v-model="menuOpen"` on `<v-menu>` and listen to `@after-leave` to resolve a pending close promise. In `switchLocale(newLocale)`, return early if `newLocale === locale.value`, set `menuOpen = false`, await the `@after-leave` promise, and run `runScopedViewTransition('locale', reducedMotion, async () => { langStore.switchLocale(newLocale); await nextTick() })`.
*   **Rationale**: Crossfades the whole screen on language change while preserving component state and preventing a ghosted dropdown menu in the old snapshot.

#### 11. `front/tests/utils/motion.spec.ts` (Create)

*   **Type / Scope**: Unit Tests (Vitest, Node environment)
*   **Proposed Changes**: Test `computeRevealCircle` (pointer coordinates vs. `(0, 0)` element-center fallback), `runScopedViewTransition` (`prefers-reduced-motion` bypass, unsupported `startViewTransition` fallback, and rapid-click `data-vt` ownership guard), and `readCssDurationMs` fallback.
*   **Rationale**: Runs cleanly in `front/vitest.config.ts`'s `environment: 'node'` without adding DOM/Vue component test dependencies.

### Verification Plan

*   **Static Analysis & Linting**: Run `yarn --cwd front lint` and `yarn --cwd front typecheck` after each slice.
*   **Unit Tests**: Run `yarn --cwd front test` (`vitest run`) to verify all existing tests plus `front/tests/utils/motion.spec.ts` pass.
*   **Build**: Run `yarn --cwd front build` to confirm Nuxt + Vuetify production build succeeds with zero SCSS or type errors.
*   **Manual & Visual Verification (Desktop & Mobile)**:
    *   **Slice 1**: Test adding and deleting pills in `MoleculesPills` on desktop (4-col) and mobile (2-col), comparing `highlightNew: false` vs. `highlightNew: true`, and verifying no animations fire on initial load, search, sort, or tab switches.
    *   **Slice 2**: Verify loading-to-list crossfade in `OrganismsPills` (both populated and empty states).
    *   **Slice 3**: Verify circular reveal from `ThemeSwitcher` click point and keyboard `Enter` activation, plus `prefers-reduced-motion: reduce` instant fallback.
    *   **Slice 4**: Verify `LanguageMenu` closes completely before the whole-screen crossfade and preserves scroll/input state.

--------------------------------------------------------------------------------

*Drafted with EGM*
