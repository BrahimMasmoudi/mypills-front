<template>
  <v-card
    rounded="xl"
    elevation="0"
    class="mypills-card pa-4 position-relative d-flex flex-column h-100"
  >
    <div class="d-flex justify-space-between align-start ga-2 mb-3">
      <div class="d-flex align-center ga-3 min-w-0 flex-grow-1">
        <v-avatar
          color="primary"
          variant="tonal"
          size="40"
          rounded="lg"
          class="flex-shrink-0"
        >
          <v-icon icon="mdi-medical-bag" size="20"/>
        </v-avatar>
        <div class="min-w-0">
          <div class="text-subtitle-1 font-weight-bold line-clamp-1">{{ item.sicknessName }}</div>
          <div class="text-caption text-medium-emphasis">
            {{ t('reminders.medsCount', item.medications.length) }}
          </div>
        </div>
      </div>

      <div class="d-flex align-center flex-shrink-0 ga-1">
        <v-btn
          v-if="item.status === 'pending'"
          icon="mdi-check-circle-outline"
          variant="tonal"
          color="success"
          :aria-label="t('status.done')"
          :loading="loadingAction === 'done'"
          :disabled="!!loadingAction"
          size="small"
          rounded="lg"
          @click="handleAction('done')"
        />

        <v-btn
          v-if="item.status === 'pending'"
          icon="mdi-pencil-outline"
          variant="tonal"
          color="primary"
          :aria-label="t('edit', 'Edit')"
          :loading="loadingAction === 'edit'"
          :disabled="!!loadingAction"
          size="small"
          rounded="lg"
          @click="handleAction('edit')"
        />

        <v-btn
          v-else-if="item.status === 'done'"
          icon="mdi-reload"
          variant="tonal"
          color="primary"
          :aria-label="t('edit', 'Restart')"
          :loading="loadingAction === 'edit'"
          :disabled="!!loadingAction"
          size="small"
          rounded="lg"
          @click="handleAction('edit')"
        />

        <v-btn
          icon="mdi-delete-outline"
          variant="tonal"
          color="error"
          :aria-label="t('meds.delete')"
          :loading="loadingAction === 'delete'"
          :disabled="!!loadingAction"
          size="small"
          rounded="lg"
          @click="handleAction('delete')"
        />
      </div>
    </div>

    <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-3 pb-3 border-b">
      <div class="d-flex align-center text-caption font-weight-semibold text-medium-emphasis tabular-nums">
        <v-icon icon="mdi-calendar-range" size="15" class="mr-1 text-primary"/>
        <span>{{ formatDate(item.startDate) }} – {{ formatDate(item.endDate) }}</span>
      </div>
      <v-chip
        :color="statusConfig[item.status].color"
        size="small"
        variant="tonal"
        rounded="pill"
        class="font-weight-bold"
      >
        {{ t(`status.${item.status}`) }}
      </v-chip>
    </div>

    <div class="d-flex flex-column ga-3">
      <div
        v-for="med in item.medications"
        :key="med.name"
        class="d-flex flex-column ga-2"
      >
        <div class="d-flex align-center ga-2 min-w-0">
          <v-icon icon="mdi-pill" size="14" class="text-primary flex-shrink-0"/>
          <span class="text-body-2 font-weight-semibold text-truncate">
            {{ med.name }}
          </span>
        </div>

        <div class="d-flex flex-wrap ga-1 pl-5">
          <v-chip
            v-for="dose in med.doses"
            :key="dose.time"
            size="x-small"
            color="primary"
            variant="tonal"
            rounded="pill"
            class="font-weight-bold tabular-nums px-2"
          >
            {{ dose.time }} · {{ med.unit === 'ml' || dose.unit === 'ml' ? `${dose.quantity} ${t('meds.ml')}` : `${dose.quantity}x` }}
          </v-chip>
        </div>
      </div>
    </div>

    <v-spacer />

    <!-- Progress Bar -->
    <div class="mt-4 pt-2">
      <div class="d-flex justify-space-between align-center text-caption mb-1 tabular-nums">
        <span class="text-medium-emphasis font-weight-medium">
          {{ item.status === 'done' ? '' : t('reminders.daysLeft', { count: daysLeft }) }}
        </span>
        <span
          class="font-weight-bold"
          :class="item.status === 'done' ? 'text-success' : progress > 0 ? 'text-primary' : 'text-medium-emphasis'"
        >
          {{ Math.round(progress) }}%
        </span>
      </div>
      <v-progress-linear
        :model-value="progress"
        :color="item.status === 'done' ? 'success' : 'primary'"
        height="6"
        rounded
        bg-color="surface-variant"
      />
    </div>
  </v-card>
</template>

<script setup lang="ts">
import { format } from 'date-fns'
import { enUS, fr } from 'date-fns/locale'
import type { ReminderGroup } from '~/types/reminder'
import { useI18n } from 'vue-i18n';
import { ref } from 'vue' // Added missing ref import
import { computeReminderProgress } from '~/utils/reminderProgress'

const props = defineProps<{
  item: ReminderGroup,
  statusConfig: any
}>()

const emit = defineEmits(['delete', 'edit', 'finish-treatment'])

const loadingAction = ref<string | null>(null)
const { t, locale } = useI18n()

const locales: Record<string, any> = { en: enUS, fr: fr }
const formatDate = (date: Date | string) => {
  if (!date) return ''
  return format(new Date(date), 'dd MMM', { locale: locales[locale.value] || enUS })
}

const handleAction = async (type: 'done' | 'failed' | 'delete' | 'edit' | 'finish-treatment') => {
  loadingAction.value = type

  // Parent must call this 'done' function to stop the loader
  const done = () => {
    loadingAction.value = null
  }

  if (type === 'done' || type === 'finish-treatment') {
    emit('finish-treatment', props.item.ids, 'done', done)
  } else if (type === 'failed') {
    emit('finish-treatment', props.item.ids, 'failed', done)
  } else {
    emit(type as 'delete' | 'edit', props.item, done)
  }
}

const progress = computed(() =>
  computeReminderProgress(props.item.status, props.item.startDate, props.item.endDate)
)

const daysLeft = computed(() => {
  const end = new Date(props.item.endDate).getTime()
  const now = new Date().getTime()
  
  if (now > end) return 0
  
  const diff = end - now
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
})
</script>

<style scoped>
.line-clamp-1 {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>