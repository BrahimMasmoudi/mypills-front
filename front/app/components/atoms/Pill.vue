<template>
  <v-card
    :class="[
      'pill-card mypills-card',
      {
        'expired-card': medication.status === 'expired',
        'pill-card-highlighted': isHighlighted,
        'pill-card-deleting': loadingAction === 'delete',
      },
    ]"
    elevation="0"
    rounded="xl"
    data-cy="medication-card"
    class="d-flex flex-column fill-height position-relative feature-card"
    @click="handleCardClick"
  >
    <div class="d-flex align-start align-sm-center justify-space-between px-2 px-sm-4 pt-2 pt-sm-4 pb-1 pb-sm-2 ga-1 ga-sm-2">
      <div class="d-flex align-center ga-2 ga-sm-3 min-w-0 flex-grow-1">
        <v-avatar
          :color="medication.status === 'expired' ? 'error' : 'primary'"
          variant="tonal"
          size="36"
          rounded="lg"
          class="d-none d-sm-flex pill-avatar flex-shrink-0"
        >
          <!-- Scored round tablet -->
          <svg
            v-if="formType === 'tablet'"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="8" />
            <path d="M6.5 12h11" />
          </svg>
          <!-- Capsule -->
          <svg
            v-else-if="formType === 'capsule'"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
            <path d="m8.5 8.5 7 7" />
          </svg>
          <!-- Bullet-shaped suppository -->
          <svg
            v-else-if="formType === 'suppository'"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M12 3c3 3 4.5 7 4.5 11.5A4.5 4.5 0 0 1 12 19a4.5 4.5 0 0 1-4.5-4.5C7.5 10 9 6 12 3Z" />
            <path d="M8.5 17h7" />
          </svg>
          <!-- Liquid bottle -->
          <svg
            v-else
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M10 3h4v3l3 4v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9l3-4V3Z" />
            <path d="M9 14h6" />
          </svg>
        </v-avatar>

        <div class="min-w-0 flex-grow-1">
          <div
            v-if="!isEditing"
            class="d-flex align-center cursor-pointer name-display rounded py-05 px-1 mx-n1"
            @click="handleNameClick"
          >
            <span class="font-weight-bold text-body-2 text-sm-subtitle-1 line-clamp-2 pill-name-text">
              {{ medication.name }}
            </span>
            <v-icon
              icon="mdi-pencil-outline"
              size="14"
              class="d-none d-sm-inline-flex ml-1 mt-1 text-medium-emphasis hover-opacity-1 flex-shrink-0"
              :class="$device.isMobile ? 'opacity-60' : 'opacity-0'"
            />
          </div>

          <v-text-field
            v-else
            v-model="editedName"
            variant="outlined"
            density="compact"
            hide-details
            class="medication-name-input"
            bg-color="surface"
            autofocus
            single-line
            :loading="loadingAction === 'rename'"
            :disabled="loadingAction === 'rename'"
            @blur="toggleEdit"
            @keydown.enter="toggleEdit"
            @click.stop
          >
            <template #append-inner>
              <v-icon
                v-if="loadingAction !== 'rename'"
                icon="mdi-check"
                color="success"
                size="small"
                class="cursor-pointer"
                @click.stop="toggleEdit"
              />
            </template>
          </v-text-field>
        </div>
      </div>

      <div class="d-flex align-center flex-shrink-0 ga-0 ga-sm-1">
        <v-btn
          v-if="medication.bareCode"
          icon="mdi-barcode-scan"
          variant="text"
          size="small"
          :color="medication.status === 'expired' ? 'error' : 'primary'"
          density="comfortable"
          class="pill-header-action-btn"
          :aria-label="medication.name"
          @click.stop="showMedicationDetails"
        />
        <v-btn
          v-else-if="medication.details"
          icon="mdi-information-outline"
          variant="text"
          size="small"
          :color="medication.status === 'expired' ? 'error' : 'primary'"
          density="comfortable"
          class="pill-header-action-btn"
          :aria-label="medication.name"
          @click.stop="showMedicationDetails"
        />
        <div class="pill-menu-inline">
          <MoleculesPillMenu
            :medication="medication"
            @increment-pills="(med, amount, done) => $emit('increment-pills', med, amount, done)"
            @decrement-pills="(med, amount, done) => $emit('decrement-pills', med, amount, done)"
            @delete-pills="(med, done) => $emit('delete-pills', med, done)"
          />
        </div>
      </div>
    </div>

    <div class="d-flex flex-wrap align-center ga-1 ga-sm-2 px-2 px-sm-4 pb-2 pb-sm-3 pt-1 flex-grow-1 align-content-start">
      <v-chip
        :color="expiryChipColor"
        :variant="medication.status === 'expired' ? 'flat' : 'tonal'"
        size="small"
        rounded="pill"
        class="font-weight-semibold tabular-nums pill-meta-chip"
        :class="{
          'expiry-chip-warning-light': isExpiringSoon && !isDark,
          'expiry-chip-success-light': medication.status !== 'expired' && !isExpiringSoon && !isDark,
        }"
      >
        <v-icon
          start
          :icon="isExpiringSoon ? 'mdi-clock-alert-outline' : 'mdi-calendar-clock'"
          size="14"
        />
        <span v-if="medication.status === 'expired'" class="text-truncate">
          <span class="d-sm-none">{{ t('meds.expiredLabel') }}</span>
          <span class="d-none d-sm-inline">{{ t('meds.expiredLabel') }} · {{ parseDate(medication.expiryDate) }}</span>
        </span>
        <span v-else class="text-truncate">Exp. {{ parseDate(medication.expiryDate) }}</span>
      </v-chip>

      <v-chip
        :color="medication.status === 'expired' ? 'error' : 'primary'"
        variant="tonal"
        size="small"
        rounded="pill"
        class="font-weight-semibold tabular-nums pill-meta-chip"
      >
        <v-icon
          start
          icon="mdi-package-variant-closed"
          size="14"
        />
        {{ medication.numberOfBoxes }} {{ t('meds.numberOfBoxes', medication.numberOfBoxes) }}
      </v-chip>
    </div>

    <v-divider class="border-opacity-50" />

    <div class="d-flex align-center justify-space-between px-2 px-sm-4 py-2 py-sm-3 ga-1 ga-sm-2">
      <v-btn
        v-if="medication.status === 'expired'"
        color="error"
        variant="tonal"
        rounded="lg"
        block
        height="36"
        prepend-icon="mdi-delete-outline"
        class="text-none font-weight-semibold remove-expired-btn"
        data-cy="remove-expired-button"
        :loading="loadingAction === 'delete'"
        @click.stop="confirmDeleteExpired"
      >
        {{ t('meds.removeExpired') }}
      </v-btn>

      <template v-else>
        <v-btn
          icon="mdi-minus"
          variant="tonal"
          color="primary"
          size="small"
          rounded="lg"
          class="pill-stepper-btn"
          data-cy="decrement-button"
          :aria-label="`${t('meds.quantity')} -`"
          :loading="loadingAction === 'decrement'"
          :disabled="medication.quantity <= 0 || loadingAction !== null"
          @click.stop="handleDecrement"
        />

        <div class="d-flex flex-column align-center min-w-0 flex-grow-1">
          <span
            class="font-weight-bold text-subtitle-1 text-sm-h6 line-height-1 quantity-value tabular-nums text-high-emphasis"
            :class="{ 'quantity-pulse': isQuantityPulsing }"
          >{{ medication.quantity }}</span>
          <span class="text-caption font-weight-medium text-medium-emphasis pill-unit-label text-truncate mw-100">
            {{ quantityUnitLabel }}
          </span>
        </div>

        <v-btn
          icon="mdi-plus"
          variant="tonal"
          color="primary"
          data-cy="increment-button"
          size="small"
          rounded="lg"
          class="pill-stepper-btn"
          :aria-label="`${t('meds.quantity')} +`"
          :loading="loadingAction === 'increment'"
          :disabled="loadingAction !== null"
          @click.stop="handleIncrement"
        />
      </template>
    </div>
  </v-card>
</template>

<script setup lang="ts">
import { VALID_FORMS, type MedicationForm, type Medication } from '~/types/medication'
import { parseDate } from '~/composables/parseDate'
import InfoDialog from '~/components/molecules/medications/InfoDialog.vue'
import ValidationWithWarningDialog from '~/components/molecules/ValidationWithWarningDialog.vue'
import { useReminderStore } from '~/store/reminder'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import type { ToastType } from '~/composables/openToast';

const { $open, $device } = useNuxtApp()
const { t } = useI18n()
const reminderStore = useReminderStore()
const theme = useTheme()
const isDark = computed(() => theme.global.current.value.dark)

const { medication, isHighlighted = false } = defineProps<{
  medication: Medication
  isHighlighted?: boolean
}>()


const emit = defineEmits<{
  (e: 'increment-pills', medication: Medication, amount: number, done: () => void): void
  (e: 'decrement-pills', medication: Medication, amount: number, done: () => void): void
  (e: 'delete-pills', medication: Medication, done: () => void): void
  (e: 'update-medication-name', medication: Medication, newName: string, done: () => void): void
}>()

// UI state for loading and editing
const loadingAction = ref<'increment' | 'decrement' | 'delete' | 'rename' | null>(null)
const isEditing = ref(false)
const editedName = ref(medication.name)
const showFooterMobile = ref(false)
const isQuantityPulsing = ref(false)
const reducedMotion = usePreferredReducedMotion()
let quantityPulseTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () => medication.quantity,
  (newQty, oldQty) => {
    if (newQty === oldQty || reducedMotion.value === 'reduce') return
    isQuantityPulsing.value = false
    nextTick(() => {
      isQuantityPulsing.value = true
      if (quantityPulseTimer) clearTimeout(quantityPulseTimer)
      quantityPulseTimer = setTimeout(() => {
        isQuantityPulsing.value = false
        quantityPulseTimer = null
      }, 220)
    })
  },
)

onBeforeUnmount(() => {
  if (quantityPulseTimer) clearTimeout(quantityPulseTimer)
})

const handleCardClick = () => {
  if ($device.isMobile) {
    showFooterMobile.value = !showFooterMobile.value
  }
}

const handleNameClick = (e: Event) => {
  if ($device.isMobile && !showFooterMobile.value) return
  e.stopPropagation()
  startEdit()
}

const startEdit = () => {
  editedName.value = medication.name
  isEditing.value = true
}

const toggleEdit = () => {
  if (isEditing.value) {
    // Only emit if name actually changed and isn't empty
    if (editedName.value.trim() && editedName.value !== medication.name) {
      loadingAction.value = 'rename'
      emit('update-medication-name', medication, editedName.value.trim(), () => {
        loadingAction.value = null
        isEditing.value = false
      })
    } else {
      editedName.value = medication.name
      isEditing.value = false
    }
  }
}



const stepAmount = computed(() => (medication.unit === 'ml' ? 5 : 1))

const handleIncrement = () => {
  loadingAction.value = 'increment'
  emit('increment-pills', medication, stepAmount.value, () => {
    loadingAction.value = null
  })
}

const handleDecrement = () => {
  const amount = Math.min(stepAmount.value, medication.quantity)
  if (amount <= 0) return
  loadingAction.value = 'decrement'
  emit('decrement-pills', medication, amount, () => {
    loadingAction.value = null
  })
}

const showMedicationDetails = async () => {
  await $open(InfoDialog, {
    scrim: true,
    isPersistent: false,
    data: medication
  })
}

const confirmDeleteExpired = async () => {
  const pending = reminderStore.reminders.filter(
    r => r.medicationId === medication.medicationId && r.status === 'pending',
  )
  const treatments = [...new Set(pending.map(r => r.sicknessName).filter(Boolean))].join(', ')
  const message = pending.length > 0
    ? t('dialogDelete.messageWithPendingReminders', { count: pending.length, treatments })
    : t('dialogDelete.message')

  const result = await $open<ToastType>(ValidationWithWarningDialog, {
    scrim: true,
    isPersistent: true,
    title: t('dialogDelete.title'),
    message,
  })

  if (result === 'success') {
    loadingAction.value = 'delete'
    emit('delete-pills', medication, () => {
      loadingAction.value = null
    })
  }
}

const getTranslatedForm = (form: string) => {
  if (!form) return ''
  const key = form.toLowerCase().split(' ')[0] as MedicationForm
  
  if (VALID_FORMS.includes(key)) {
    return t(`forms.${key}`)
  }
  
  return t('meds.quantity')
}

const formType = computed<'tablet' | 'capsule' | 'suppository' | 'liquid'>(() => {
  if (medication.unit === 'ml') return 'liquid'
  const form = medication.details?.form?.toLowerCase() ?? ''
  if (form.includes('supposit')) return 'suppository'
  if (form.includes('sirop') || form.includes('solution') || form.includes('suspension')) return 'liquid'
  if (form.includes('gélule') || form.includes('capsule')) return 'capsule'
  return 'tablet'
})

const isExpiringSoon = computed(() => {
  if (medication.status === 'expired') return false
  const raw = medication.expiryDate as any
  const expiryMs = raw?.toDate ? raw.toDate().getTime() : new Date(raw).getTime()
  if (Number.isNaN(expiryMs)) return false
  const daysUntilExpiry = (expiryMs - Date.now()) / (1000 * 60 * 60 * 24)
  return daysUntilExpiry > 0 && daysUntilExpiry <= 90
})

const expiryChipColor = computed(() => {
  if (medication.status === 'expired') return 'error'
  if (isExpiringSoon.value) return 'warning'
  return 'success'
})

const quantityUnitLabel = computed(() => {
  if (medication.unit === 'ml') return t('meds.ml')
  const form = medication.details?.form
  if (form) {
    const key = form.toLowerCase().split(' ')[0] as MedicationForm
    if (VALID_FORMS.includes(key)) {
      return t(`forms.${key}`, medication.quantity)
    }
  }
  return t('meds.pills', medication.quantity)
})


</script>

<style scoped>
.pill-card {
  overflow: hidden;
}

.pill-name-text {
  line-height: 1.3;
  word-break: break-word;
}

@media (min-width: 600px) {
  .name-display {
    min-height: 2.6em;
  }
}

.min-w-0 {
  min-width: 0;
}

.mt-05 {
  margin-top: 2px;
}

.py-05 {
  padding-top: 2px;
  padding-bottom: 2px;
}

.opacity-60 {
  opacity: 0.6;
}

.expiry-chip-success-light {
  color: #166534 !important;
}

.expiry-chip-warning-light {
  color: #92400e !important;
}

.pill-card-deleting {
  pointer-events: none;
  opacity: 0.7;
}

.pill-card-highlighted {
  animation: pill-highlight-pulse 1.1s var(--motion-ease-out);
}

.quantity-value {
  display: inline-block;
}

.quantity-pulse {
  animation: quantity-bump var(--motion-duration-fast) var(--motion-ease-out);
}

@keyframes pill-highlight-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-primary), 0.45);
  }
  50% {
    box-shadow: 0 0 0 4px rgba(var(--v-theme-primary), 0.28);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-primary), 0);
  }
}

@keyframes quantity-bump {
  0% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.18);
  }
  100% {
    transform: scale(1);
  }
}

.pill-card:hover {
  transform: translateY(-2px);
}

.expired-card {
  border: 1px solid rgb(var(--v-theme-error));
}

.pill-image-container {
  height: 64px;
  width: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
}

:deep(.pill-icon svg) {
  width: 100% !important;
  height: 100% !important;
  filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.1));
}

.name-display:hover {
  background-color: rgba(0, 0, 0, 0.03);
}

.name-display:hover .hover-opacity-1 {
  opacity: 1 !important;
}

.hover-opacity-1 {
  transition: opacity 0.2s ease;
}

.medication-name-input :deep(.v-field__input) {
  text-align: center;
  font-weight: 600;
  font-size: 1.1rem;
}

.line-height-1 {
  line-height: 1;
}

.z-index-1 {
  z-index: 1;
}

.pill-image-container.mobile-image {
  height: 48px;
  width: 48px;
}

.line-clamp-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.2;
}

.opacity-100 {
  opacity: 1 !important;
}

.feature-card {
  background: var(--card-bg);
}

.lh-1 {
  line-height: 1;
}

.text-xs {
  font-size: 0.65rem !important;
  line-height: 1.1;
}

.gap-1 {
  gap: 4px;
}

.mw-100 {
  max-width: 100%;
}

.remove-expired-btn {
  letter-spacing: 0 !important;
  font-size: 0.8125rem !important;
}

@media (max-width: 599px) {
  .remove-expired-btn {
    font-size: 0.75rem !important;
    padding-left: 8px !important;
    padding-right: 8px !important;
  }
  .pill-name-text {
    font-size: 0.8125rem !important;
    line-height: 1.2 !important;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow-wrap: normal;
    word-break: normal;
  }

  .pill-header-action-btn {
    width: 26px !important;
    height: 26px !important;
  }

  .pill-header-action-btn :deep(.v-icon) {
    font-size: 16px !important;
  }

  .pill-meta-chip {
    max-width: 100%;
    font-size: 0.6875rem !important;
    height: 21px !important;
    padding: 0 7px !important;
  }

  .pill-meta-chip :deep(.v-icon) {
    font-size: 11px !important;
  }

  .pill-meta-chip :deep(.v-chip__content) {
    min-width: 0;
    overflow: hidden;
  }

  .pill-stepper-btn {
    width: 30px !important;
    height: 30px !important;
    position: relative;
  }

  .pill-stepper-btn::after,
  .pill-menu-inline :deep(.v-btn)::after {
    content: '';
    position: absolute;
    inset: -7px;
  }

  .pill-unit-label {
    font-size: 0.65rem !important;
  }
}
</style>