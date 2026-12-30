<template>
  <v-sheet v-if="isLoading" width="100%" height="100%">
    <MoleculesReminderSkeletonLoader />
  </v-sheet>

  <v-sheet
    v-else
    width="100%"
    min-height="calc(100vh - 64px)"
    color="transparent"
    class="d-flex flex-column align-start pa-4 pa-sm-6 pb-24"
  >

    <div class="w-100 flex-shrink-0">
      <div class="d-flex flex-column flex-sm-row align-sm-center justify-space-between ga-3 mb-5">
        <div class="min-w-0">
          <h1 class="text-h5 text-sm-h4 font-weight-bold text-primary mb-1">{{ t('reminders.title') }}</h1>
          <p class="text-body-2 text-sm-body-1 text-medium-emphasis mb-0">{{ t('reminders.subtitle') }}</p>
        </div>

        <v-btn-toggle
          v-if="!isMobileViewport"
          v-model="viewType"
          mandatory
          color="primary"
          variant="outlined"
          density="comfortable"
          rounded="lg"
          class="flex-shrink-0 bg-surface"
        >
          <v-btn value="grid" icon="mdi-view-grid-outline" aria-label="Grid view"/>
          <v-btn value="table" icon="mdi-view-list" aria-label="Table view"/>
        </v-btn-toggle>
      </div>
    </div>

    <v-sheet
      v-if="groupedReminders.length === 0"
      color="transparent"
      class="w-100 flex-grow-1 d-flex flex-column align-center justify-center py-12"
    >
      <v-avatar
        color="primary"
        variant="tonal"
        size="72"
        rounded="xl"
        class="mb-4"
      >
        <v-icon icon="mdi-calendar-blank" size="36" />
      </v-avatar>
      <p class="text-h6 font-weight-semibold text-medium-emphasis text-center">{{ t('reminders.empty') }}</p>
    </v-sheet>

    <div v-else class="w-100 flex-grow-1">
      <v-row v-if="isMobileViewport || viewType === 'grid'" class="d-flex align-stretch justify-start mt-0">
        <v-col
          v-for="reminder in groupedReminders"
          :key="reminder.sicknessName"
          cols="12"
          sm="6"
          lg="4"
          xl="3"
        >
          <MoleculesReminderCard
            :item="reminder"
            :status-config="statusConfig"
            @delete="handleDelete"
            @edit="handleEdit"
            @finish-treatment="finishTreatment"
          />
        </v-col>
      </v-row>

      <MoleculesReminderDataTable
        v-else-if="viewType === 'table'"
        :items="groupedReminders"
        :loading="isLoading"
        :headers="headers"
        :status-config="statusConfig"
        @delete="handleDelete"
        @edit="handleEdit"
        @finish-treatment="finishTreatment"
      />
    </div>
  </v-sheet>
</template>

<script setup lang="ts">
import type { LocationQueryValue } from 'vue-router'
import { storeToRefs } from 'pinia'
import { format } from 'date-fns'
import type { ReminderGroup, ReminderStatus } from '~/types/reminder'
import type { ToastType } from '~/composables/openToast'
import ValidationWithWarningDialog from '~/components/molecules/ValidationWithWarningDialog.vue'
import ValidationPrimaryDialog from '~/components/molecules/ValidationPrimaryDialog.vue'
import { useI18n } from 'vue-i18n';
import { useDisplay } from 'vuetify';
import { useReminderStore } from '~/store/reminder';
import { useMedicationsStore } from '~/store/medications';
import EditReminderDialog from '~/components/molecules/reminder/EditDialog.vue';
import MoleculesReminderConfirmationDialog from '~/components/molecules/reminder/ConfirmationDialog.vue';

const { t } = useI18n()
const { smAndDown } = useDisplay()
const { $open, $device } = useNuxtApp()
const isMobileViewport = computed(() => smAndDown.value || $device.isMobile)
const reminderStore = useReminderStore()
const medicationStore = useMedicationsStore()
const { reminders, isLoading } = storeToRefs(reminderStore)
const { medications } = storeToRefs(medicationStore)
const viewType = ref<'grid' | 'table'>('grid')

const route = useRoute()

const handlePostponeActions = async (action: 'confirm' | 'taken' | 'postpone-1h' | 'postpone-later' | undefined, reminderId: string | undefined) => {
  if (!action || !reminderId) return

  // Wait for reminders to load
  if (isLoading.value) {
    const unwatch = watch(isLoading, (val) => {
      if (!val) {
        unwatch()
        handlePostponeActions(action, reminderId)
      }
    })
    return
  }

  const reminder = reminders.value.find(r => r.reminderId === reminderId)
  if (!reminder) return

  if (action === 'confirm') {
    const result = await $open<string>(MoleculesReminderConfirmationDialog, {
      item: reminder,
      scrim: true,
      isPersistent: true,
    })

    if (result === 'taken') {
      await handlePostponeActions('taken', reminderId)
    } else if (result === 'postpone-1h') {
      await handlePostponeActions('postpone-1h', reminderId)
    } else if (result === 'postpone-later') {
      await handlePostponeActions('postpone-later', reminderId)
    }
    return
  }

  if (action === 'taken') {
    const result = await reminderStore.updateRemindersStatus([reminderId as string], 'done')
    openToast('success', t('reminderDialog.toast.successUpdate'))

    if (result?.lowStockItems && result.lowStockItems.length > 0) {
      result.lowStockItems.forEach(item => {
        const warningKey = item.unit === 'ml' ? 'meds.lowStockWarningMl' : 'meds.lowStockWarning'
        openToast('warning', t(warningKey, {
          name: item.medicationName,
          count: item.remainingQuantity
        }))
      })
    }

  } else if (action === 'postpone-1h') {
    await reminderStore.postponeReminderBy1h(reminderId as string)
    openToast('success', t('reminderDialog.toast.successUpdate'))

  } else if (action === 'postpone-later') {
    const reminder = reminders.value.find(r => r.reminderId === reminderId)
    if (!reminder) return

    // Find the group this reminder belongs to
    const group = groupedReminders.value.find(g => g.ids.includes(reminderId as string))
    if (group) {
      handleEdit(group, () => {})
    }
  }
}

onMounted(async () => {
  medicationStore.initMedications()
  const { action, reminderId } = route.query
  handlePostponeActions(action as 'confirm' | 'taken' | 'postpone-1h' | 'postpone-later' | undefined, reminderId as string | undefined)
})

watch(() => route.query, (newQuery) => {
  const { action, reminderId } = newQuery
  handlePostponeActions(action as 'confirm' | 'taken' | 'postpone-1h' | 'postpone-later' | undefined, reminderId as string | undefined)
})

useSeoMeta({
  title: () => t('nav.reminders')
})

const validMedications = computed(() =>
    medications.value?.filter(m => m.status === 'valid') ?? []
)

const groupedReminders = computed((): ReminderGroup[] => {
  const rawReminders = reminders.value
  if (!rawReminders?.length) return []

  const groups = new Map<string, any>()

  rawReminders.forEach((r) => {
    const key = r.sicknessName || 'General'
    if (!groups.has(key)) {
      groups.set(key, {
        sicknessName: key,
        startDate: new Date(r.scheduledTime),
        endDate: new Date(r.scheduledTime),
        medsMap: new Map<string, { medicationId: string, unit: 'pills' | 'ml', doses: Map<string, string | number> }>(),
        ids: [],
        status: r.status,
        fullObject: r
      })
    }

    const group = groups.get(key)!
    const rDate = new Date(r.scheduledTime)

    if (rDate < group.startDate) group.startDate = rDate
    if (rDate > group.endDate) group.endDate = rDate

    if (!group.medsMap.has(r.medName)) {
      group.medsMap.set(r.medName, {
        medicationId: r.medicationId,
        unit: r.unit ?? 'pills',
        doses: new Map<string, string | number>(),
      })
    }

    const medEntry = group.medsMap.get(r.medName)!
    if (!medEntry.medicationId && r.medicationId) medEntry.medicationId = r.medicationId
    if (r.unit === 'ml') medEntry.unit = 'ml'

    const timeStr = format(rDate, 'HH:mm')
    medEntry.doses.set(timeStr, r.quantity)
    group.ids.push(r.reminderId)

    if (r.status === 'failed') group.status = 'failed'
    else if (group.status !== 'failed' && r.status === 'pending') group.status = 'pending'
    else if (group.status !== 'failed' && group.status !== 'pending' && r.status === 'done') group.status = 'done'
  })

  return Array.from(groups.values()).map((g) => {
    const medsEntries = Array.from(g.medsMap.entries()) as [string, { medicationId: string, unit: 'pills' | 'ml', doses: Map<string, string | number> }][]

    const medications = medsEntries.map(([name, medEntry]) => ({
      name,
      medicationId: medEntry.medicationId,
      unit: medEntry.unit,
      doses: Array.from(medEntry.doses.entries())
          .map(([time, quantity]) => ({ time, quantity, unit: medEntry.unit }))
          .sort((a, b) => a.time.localeCompare(b.time))
    }))

    return {
      sicknessName: g.sicknessName,
      medNames: medications.map(m => m.name),
      medications: medications,
      startDate: g.startDate,
      endDate: g.endDate,
      ids: g.ids,
      status: g.status,
      fullObject: g.fullObject,
      doses: medications.flatMap(m => m.doses)
    } as unknown as ReminderGroup
  })
})

const statusConfig = {
  pending: { color: 'warning', icon: 'mdi-timer-sand' },
  done: { color: 'success', icon: 'mdi-check-circle' },
  failed: { color: 'error', icon: 'mdi-alert-circle' }
}

const headers = computed(() => [
  { title: t('reminders.table.sicknessName'), key: 'sicknessName', align: 'start' as const },
  { title: t('reminders.table.medication'), key: 'medName', align: 'start' as const },
  { title: t('reminderDialog.dateRange'), key: 'dateRange', align: 'start' as const },
  { title: t('reminderDialog.frequency'), key: 'doses', align: 'start' as const },
  { title: t('reminders.table.status'), key: 'status', align: 'center' as const },
  { title: '', key: 'actions', align: 'end' as const, sortable: false },
])

const finishTreatment = async (ids: string[], status: ReminderStatus, done: () => void) => {
  if (status === 'done') {
    const confirm = await $open<ToastType>(ValidationPrimaryDialog, {
      scrim: true,
      isPersistent: true,
      message: t('reminderDialogValidate.message')
    })

    if (confirm !== 'success') {
      done()
      return
    }
  }

  try {
    const result = await reminderStore.updateRemindersStatus(ids, status)
    if (status === 'done') {
      openToast('success', t('reminderDialog.toast.successUpdate'))
      if (result?.lowStockItems && result.lowStockItems.length > 0) {
        result.lowStockItems.forEach(item => {
          const warningKey = item.unit === 'ml' ? 'meds.lowStockWarningMl' : 'meds.lowStockWarning'
          openToast('warning', t(warningKey, {
            name: item.medicationName,
            count: item.remainingQuantity
          }))
        })
      }
    }
  } finally {
    done()
  }
}

const handleEdit = async (item: ReminderGroup, done: () => void) => {
  try {
    const result = await $open<ToastType>(EditReminderDialog, {
      scrim: true,
      isPersistent: true,
      item: item,
      validMedications: validMedications.value,
      reminders: reminders.value,
      updateReminder: async (payload: any) => {
        await reminderStore.updateReminder(payload)
      }
    })

    if (result === 'success') {
      openToast('success', t('reminderDialog.toast.successUpdate'))
    } else if(result === 'error') {
      openToast('error', t('reminderDialog.toast.errorUpdate'))
    }
  } finally {
    done()
  }
}

const handleDelete = async (item: ReminderGroup, done: () => void) => {
  const result = await $open<ToastType>(ValidationWithWarningDialog, {
    scrim: true,
    isPersistent: true,
    title: t('reminders.dialogDelete.title'),
    message: t('reminders.dialogDelete.message')
  })

  if (result === 'success') {
    try {
      await reminderStore.deleteReminders(item)
    } finally {
      done()
    }
  } else {
    done()
  }
}
</script>