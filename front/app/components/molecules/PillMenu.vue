<template>
  <div class="d-inline-flex align-center">
    <v-menu location="bottom end">
      <template #activator="{ props }">
        <v-btn
          v-bind="props"
          icon="mdi-dots-vertical"
          variant="text"
          color="medium-emphasis"
          size="small"
          density="comfortable"
          data-cy="pill-menu-button"
          :aria-label="t('meds.menu', 'Options')"
          :loading="loadingAction !== null"
          @click.stop
        />
      </template>
      <v-list density="compact" class="rounded-lg">
        <!-- Quantity edit for expired items -->
        <template v-if="medication.status === 'expired'">
          <v-list-item
            class="menu-item"
            @click="handleIncrement(stepAmount)"
          >
            <template #prepend>
              <v-icon icon="mdi-plus" color="primary" size="small"/>
            </template>
            <v-list-item-title class="text-body-2">
              {{ t('meds.quantity') }} +{{ stepAmount }}
            </v-list-item-title>
          </v-list-item>
          <v-list-item
            class="menu-item"
            :disabled="medication.quantity <= 0"
            @click="handleDecrement(Math.min(stepAmount, medication.quantity))"
          >
            <template #prepend>
              <v-icon icon="mdi-minus" color="warning" size="small"/>
            </template>
            <v-list-item-title class="text-body-2">
              {{ t('meds.quantity') }} -{{ stepAmount }}
            </v-list-item-title>
          </v-list-item>
          <v-divider class="my-1"/>
        </template>

        <!-- Add Box -->
        <v-list-item
          v-if="(medication.unitsPerBox || 1) > 1"
          class="menu-item"
          @click="handleIncrement(medication.unitsPerBox)"
        >
          <template #prepend>
            <v-icon icon="mdi-plus-box-outline" color="primary" size="small"/>
          </template>
          <v-list-item-title class="text-body-2">
            {{ medication.unit === 'ml'
              ? t('meds.addBottle', { count: medication.unitsPerBox })
              : t('meds.addBox', { count: medication.unitsPerBox }) }}
          </v-list-item-title>
        </v-list-item>

        <!-- Remove Box -->
        <v-list-item
          v-if="(medication.unitsPerBox || 1) > 1"
          class="menu-item"
          :disabled="medication.quantity < (medication.unitsPerBox || 1)"
          @click="handleDecrement(medication.unitsPerBox)"
        >
          <template #prepend>
            <v-icon icon="mdi-minus-box-outline" color="warning" size="small"/>
          </template>
          <v-list-item-title class="text-body-2">
            {{ medication.unit === 'ml'
              ? t('meds.removeBottle', { count: medication.unitsPerBox })
              : t('meds.removeBox', { count: medication.unitsPerBox }) }}
          </v-list-item-title>
        </v-list-item>

        <v-divider v-if="(medication.unitsPerBox || 1) > 1" class="my-1"/>

        <!-- Update Box -->
        <v-list-item
          class="menu-item"
          @click="openUpdateUnitsDialog"
        >
          <template #prepend>
            <v-icon :icon="medication.unit === 'ml' ? 'mdi-flask-outline' : 'mdi-package-variant-closed'" color="primary" size="small"/>
          </template>
          <v-list-item-title class="text-body-2">
            {{ medication.unit === 'ml' ? t('meds.updateBottle') : t('meds.updateBox') }}
          </v-list-item-title>
        </v-list-item>

        <v-divider class="my-1"/>

        <!-- Delete -->
        <v-list-item
          color="error"
          class="menu-item"
          data-cy="menu-delete-button"
          @click="confirmDelete"
        >
          <template #prepend>
            <v-icon icon="mdi-delete-outline" color="error" size="small"/>
          </template>
          <v-list-item-title class="text-body-2 text-error">
            {{ t('meds.delete') }}
          </v-list-item-title>
        </v-list-item>
      </v-list>
    </v-menu>
  </div>
</template>

<script setup lang="ts">
import type { Medication } from '~/types/medication'
import ValidationWithWarningDialog from '~/components/molecules/ValidationWithWarningDialog.vue'
import UpdateUnitsDialog from '~/components/molecules/medications/UpdateUnitsDialog.vue'
import { useReminderStore } from '~/store/reminder'
import Toast from '~/components/molecules/Toast.vue'
import { useI18n } from 'vue-i18n'
import type { ToastType } from '~/composables/openToast'

const { $open } = useNuxtApp()
const { t } = useI18n()
const reminderStore = useReminderStore()

const { medication } = defineProps<{
  medication: Medication
}>()

const emit = defineEmits<{
  (e: 'increment-pills', medication: Medication, amount: number, done: () => void): void
  (e: 'decrement-pills', medication: Medication, amount: number, done: () => void): void
  (e: 'delete-pills', medication: Medication, done: () => void): void
}>()

const loadingAction = ref<'increment' | 'decrement' | 'delete' | null>(null)
const stepAmount = computed(() => (medication.unit === 'ml' ? 5 : 1))

const handleIncrement = (amount = 1) => {
  loadingAction.value = 'increment'
  emit('increment-pills', medication, amount, () => {
    loadingAction.value = null
  })
}

const handleDecrement = (amount = 1) => {
  loadingAction.value = 'decrement'
  emit('decrement-pills', medication, amount, () => {
    loadingAction.value = null
  })
}

const confirmDelete = async () => {
  const pending = reminderStore.reminders.filter(
    (r) => r.medicationId === medication.medicationId && r.status === 'pending'
  )
  const treatments = [...new Set(pending.map((r) => r.sicknessName).filter(Boolean))].join(', ')
  const message = pending.length > 0
    ? t('dialogDelete.messageWithPendingReminders', { count: pending.length, treatments })
    : t('dialogDelete.message')

  const result = await $open<ToastType>(ValidationWithWarningDialog, {
    scrim: true,
    isPersistent: true,
    title: t('dialogDelete.title'),
    message
  })

  if (result === 'success') {
    loadingAction.value = 'delete'
    emit('delete-pills', medication, () => {
      loadingAction.value = null
    })
  }
}

const openUpdateUnitsDialog = async () => {
  const result = await $open(UpdateUnitsDialog, {
    scrim: true,
    isPersistent: false,
    medication: medication
  })

  if (result === 'success') {
    openToast('success', t('meds.toast.updated'))
  } else if (result === 'error') {
    openToast('error', t('meds.toast.error'))
  }
}
</script>

<style scoped>
.z-index-1 {
  z-index: 1;
}
.menu-item {
  cursor: pointer;
}
</style>
