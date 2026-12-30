<template>
  <v-sheet v-if="medications?.length ?? 0 > 0" width="100%" color="transparent">
    <TransitionGroup
      tag="div"
      :name="suppressTransitions ? '' : 'pill-grid'"
      class="pill-grid position-relative mt-0"
      @before-leave="onBeforeLeave"
      @after-leave="onAfterLeave"
      @leave-cancelled="onLeaveCancelled"
    >
      <div
        v-for="medication in medications"
        :key="medication.medicationId"
        :ref="(el) => setColRef(medication.medicationId, el)"
        class="pill-grid-item"
      >
        <AtomsPill
          :medication="medication"
          :is-highlighted="highlightNew && medication.medicationId === lastCreatedMedicationId"
          @decrement-pills="(med, amount, done) => $emit('decrement-pills', med, amount, done)"
          @increment-pills="(med, amount, done) => $emit('increment-pills', med, amount, done)"
          @delete-pills="(med, done) => $emit('delete-pills', med, done)"
          @update-medication-name="(med, name, done) => $emit('update-medication-name', med, name, done)"
        />
      </div>
    </TransitionGroup>
  </v-sheet>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue'
import type { Medication } from '~/types/medication'
import { useMedicationsStore } from '~/store/medications'

const {
  medications,
  suppressTransitions = false,
  highlightNew = false,
} = defineProps<{
  medications: Medication[] | undefined
  suppressTransitions?: boolean
  highlightNew?: boolean
}>()

defineEmits<{
  (e: 'increment-pills', medication: Medication, amount: number, done: () => void): void
  (e: 'decrement-pills', medication: Medication, amount: number, done: () => void): void
  (e: 'delete-pills', medication: Medication, done: () => void): void
  (e: 'update-medication-name', medication: Medication, newName: string, done: () => void): void
}>()

const medicationsStore = useMedicationsStore()
const { lastCreatedMedicationId } = storeToRefs(medicationsStore)
const reducedMotion = usePreferredReducedMotion()
const colElements = new Map<string, HTMLElement>()
let clearHighlightTimer: ReturnType<typeof setTimeout> | null = null

const setColRef = (id: string, el: Element | ComponentPublicInstance | null) => {
  if (!el) {
    colElements.delete(id)
    return
  }
  const domEl = '$el' in el ? (el.$el as HTMLElement | undefined) : (el as HTMLElement)
  if (domEl) {
    colElements.set(id, domEl)
  }
}

const clearLeavingStyles = (el: Element) => {
  const htmlEl = el as HTMLElement
  htmlEl.style.width = ''
  htmlEl.style.height = ''
  htmlEl.style.left = ''
  htmlEl.style.top = ''
  htmlEl.style.position = ''
  htmlEl.style.pointerEvents = ''
}

const onBeforeLeave = (el: Element) => {
  const htmlEl = el as HTMLElement
  const { width, height } = htmlEl.getBoundingClientRect()
  htmlEl.style.width = `${width}px`
  htmlEl.style.height = `${height}px`
  htmlEl.style.left = `${htmlEl.offsetLeft}px`
  htmlEl.style.top = `${htmlEl.offsetTop}px`
  htmlEl.style.position = 'absolute'
  htmlEl.style.pointerEvents = 'none'
}

const onAfterLeave = (el: Element) => {
  clearLeavingStyles(el)
}

const onLeaveCancelled = (el: Element) => {
  clearLeavingStyles(el)
}

watch(
  [lastCreatedMedicationId, () => medications?.length],
  async ([createdId]) => {
    if (!highlightNew || !createdId) return
    await nextTick()
    const target = colElements.get(createdId)
    if (!target) return

    target.scrollIntoView({
      behavior: reducedMotion.value === 'reduce' ? 'auto' : 'smooth',
      block: 'nearest',
    })

    if (clearHighlightTimer) {
      clearTimeout(clearHighlightTimer)
    }
    clearHighlightTimer = setTimeout(() => {
      medicationsStore.clearLastCreatedMedicationId()
      clearHighlightTimer = null
    }, 1200)
  },
  { flush: 'post' },
)

onBeforeUnmount(() => {
  if (clearHighlightTimer) {
    clearTimeout(clearHighlightTimer)
  }
})
</script>

<style scoped>
.pill-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 8px 0 120px;
  align-items: stretch;
}

@media (min-width: 600px) {
  .pill-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
}

@media (min-width: 960px) {
  .pill-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
}

@media (min-width: 1200px) {
  .pill-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px;
  }
}

.pill-grid-item {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.pill-grid-enter-active,
.pill-grid-leave-active {
  transition:
    opacity var(--motion-duration-base) var(--motion-ease-out),
    transform var(--motion-duration-base) var(--motion-ease-out);
}

.pill-grid-move {
  transition: transform var(--motion-duration-base) var(--motion-ease-out);
}

.pill-grid-enter-from,
.pill-grid-leave-to {
  opacity: 0;
  transform: scale(0.96);
}
</style>
