<template>
  <div class="template-builder">
    <div class="d-flex flex-wrap ga-2">
      <v-chip
        v-for="starter in starters"
        :key="starter.id"
        :color="starter.color"
        :variant="activeTemplate === starter.id ? 'flat' : 'tonal'"
        size="small"
        clickable
        :data-cy="`assistant-starter-${starter.id}`"
        @click="selectStarter(starter.id)"
      >
        <v-icon :icon="starter.icon" size="14" class="mr-1" />
        {{ starter.label }}
      </v-chip>
    </div>

    <v-sheet
      v-if="activeTemplate"
      rounded="lg"
      class="template-sentence-box mt-3 pa-3"
    >
      <!-- 1. Expiring medications -->
      <div v-if="activeTemplate === 'expiring'" class="d-flex flex-wrap align-center ga-2">
        <span class="text-body-2">{{ t('assistant.templates.expiringPrefix') }}</span>

        <v-menu v-model="menus.days" :close-on-content-click="false" max-height="320">
          <template #activator="{ props: menuProps }">
            <v-chip
              v-bind="menuProps"
              color="primary"
              variant="tonal"
              size="small"
              clickable
              aria-haspopup="menu"
            >
              {{ t('assistant.templates.daysValue', { count: withinDays }) }}
              <v-icon icon="mdi-chevron-down" size="14" class="ml-1" />
            </v-chip>
          </template>
          <v-card min-width="200" class="pa-3">
            <div class="d-flex flex-wrap ga-1 mb-2">
              <v-chip
                v-for="d in [7, 30, 60, 90]"
                :key="d"
                size="x-small"
                color="primary"
                :variant="withinDays === d ? 'flat' : 'tonal'"
                clickable
                @click="withinDays = d; menus.days = false"
              >
                {{ d }}d
              </v-chip>
            </div>
            <v-text-field
              v-model.number="withinDays"
              type="number"
              min="1"
              max="365"
              density="compact"
              variant="outlined"
              hide-details
              :label="t('assistant.templates.customDays')"
            />
          </v-card>
        </v-menu>
      </div>

      <!-- 2. Reminders -->
      <div v-else-if="activeTemplate === 'reminders'" class="d-flex flex-wrap align-center ga-2">
        <span class="text-body-2">{{ t('assistant.templates.remindersPrefix') }}</span>

        <v-menu v-model="menus.status" max-height="260">
          <template #activator="{ props: menuProps }">
            <v-chip
              v-bind="menuProps"
              color="primary"
              variant="tonal"
              size="small"
              clickable
              aria-haspopup="menu"
            >
              {{ t(`assistant.templates.reminderStatuses.${reminderStatus}`) }}
              <v-icon icon="mdi-chevron-down" size="14" class="ml-1" />
            </v-chip>
          </template>
          <v-list density="compact">
            <v-list-item
              v-for="st in (['pending', 'done', 'all'] as const)"
              :key="st"
              @click="reminderStatus = st"
            >
              <v-list-item-title>{{ t(`assistant.templates.reminderStatuses.${st}`) }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>

        <span class="text-body-2">{{ t('assistant.templates.remindersSuffix') }}</span>
      </div>

      <!-- 3. Update stock -->
      <div v-else-if="activeTemplate === 'updateStock'" class="d-flex flex-wrap align-center ga-2">
        <span class="text-body-2">{{ t('assistant.templates.stockPrefix') }}</span>

        <v-menu v-model="menus.direction" max-height="220">
          <template #activator="{ props: menuProps }">
            <v-chip
              v-bind="menuProps"
              color="primary"
              variant="tonal"
              size="small"
              clickable
              aria-haspopup="menu"
            >
              {{ t(`assistant.templates.directions.${stockDirection}`) }}
              <v-icon icon="mdi-chevron-down" size="14" class="ml-1" />
            </v-chip>
          </template>
          <v-list density="compact">
            <v-list-item
              v-for="dir in (['used', 'added'] as const)"
              :key="dir"
              @click="stockDirection = dir"
            >
              <v-list-item-title>{{ t(`assistant.templates.directions.${dir}`) }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>

        <v-menu v-model="menus.amount" :close-on-content-click="false" max-height="280">
          <template #activator="{ props: menuProps }">
            <v-chip
              v-bind="menuProps"
              color="primary"
              variant="tonal"
              size="small"
              clickable
              aria-haspopup="menu"
            >
              {{ stockAmount }}
              <v-icon icon="mdi-chevron-down" size="14" class="ml-1" />
            </v-chip>
          </template>
          <v-card min-width="180" class="pa-3">
            <div class="d-flex flex-wrap ga-1 mb-2">
              <v-chip
                v-for="n in [1, 2, 3, 5]"
                :key="n"
                size="x-small"
                color="primary"
                :variant="stockAmount === n ? 'flat' : 'tonal'"
                clickable
                @click="stockAmount = n; menus.amount = false"
              >
                {{ n }}
              </v-chip>
            </div>
            <v-text-field
              v-model.number="stockAmount"
              type="number"
              min="1"
              max="500"
              density="compact"
              variant="outlined"
              hide-details
              :label="t('assistant.templates.customAmount')"
            />
          </v-card>
        </v-menu>

        <v-menu v-model="menus.unit" max-height="220">
          <template #activator="{ props: menuProps }">
            <v-chip
              v-bind="menuProps"
              color="primary"
              variant="tonal"
              size="small"
              clickable
              aria-haspopup="menu"
            >
              {{ t(`assistant.templates.unitTypes.${stockUnitType}`) }}
              <v-icon icon="mdi-chevron-down" size="14" class="ml-1" />
            </v-chip>
          </template>
          <v-list density="compact">
            <v-list-item
              v-for="u in (['pills', 'boxes'] as const)"
              :key="u"
              @click="stockUnitType = u"
            >
              <v-list-item-title>{{ t(`assistant.templates.unitTypes.${u}`) }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>

        <span class="text-body-2">{{ t('assistant.templates.stockOf') }}</span>

        <v-menu v-model="menus.med" :close-on-content-click="false" max-height="320">
          <template #activator="{ props: menuProps }">
            <v-chip
              v-bind="menuProps"
              :color="selectedMedication ? 'primary' : 'warning'"
              variant="tonal"
              size="small"
              clickable
              data-cy="assistant-select-med-chip"
              aria-haspopup="menu"
            >
              {{ selectedMedication?.name ?? t('assistant.templates.selectMedication') }}
              <v-icon icon="mdi-chevron-down" size="14" class="ml-1" />
            </v-chip>
          </template>
          <v-card min-width="240" max-width="300" class="pa-2">
            <v-text-field
              v-if="medications.length > 6"
              v-model="medSearch"
              density="compact"
              variant="outlined"
              hide-details
              prepend-inner-icon="mdi-magnify"
              class="mb-2"
              :placeholder="t('search')"
            />
            <v-list density="compact" max-height="220" class="overflow-y-auto">
              <v-list-item
                v-if="filteredMedications.length === 0"
                disabled
              >
                <v-list-item-title>{{ t('assistant.templates.noMedications') }}</v-list-item-title>
              </v-list-item>
              <v-list-item
                v-for="med in filteredMedications"
                :key="med.medicationId"
                @click="selectedMedicationId = med.medicationId; menus.med = false"
              >
                <v-list-item-title>{{ med.name }}</v-list-item-title>
                <v-list-item-subtitle>{{ med.quantity }} {{ med.unit ?? 'pills' }}</v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>
      </div>

      <!-- 4. Delete medication -->
      <div v-else-if="activeTemplate === 'deleteMedication'" class="d-flex flex-wrap align-center ga-2">
        <span class="text-body-2">{{ t('assistant.templates.deletePrefix') }}</span>

        <v-menu v-model="menus.med" :close-on-content-click="false" max-height="320">
          <template #activator="{ props: menuProps }">
            <v-chip
              v-bind="menuProps"
              :color="selectedMedication ? 'error' : 'warning'"
              variant="tonal"
              size="small"
              clickable
              data-cy="assistant-select-med-chip"
              aria-haspopup="menu"
            >
              {{ selectedMedication?.name ?? t('assistant.templates.selectMedication') }}
              <v-icon icon="mdi-chevron-down" size="14" class="ml-1" />
            </v-chip>
          </template>
          <v-card min-width="240" max-width="300" class="pa-2">
            <v-text-field
              v-if="medications.length > 6"
              v-model="medSearch"
              density="compact"
              variant="outlined"
              hide-details
              prepend-inner-icon="mdi-magnify"
              class="mb-2"
              :placeholder="t('search')"
            />
            <v-list density="compact" max-height="220" class="overflow-y-auto">
              <v-list-item
                v-if="filteredMedications.length === 0"
                disabled
              >
                <v-list-item-title>{{ t('assistant.templates.noMedications') }}</v-list-item-title>
              </v-list-item>
              <v-list-item
                v-for="med in filteredMedications"
                :key="med.medicationId"
                @click="selectedMedicationId = med.medicationId; menus.med = false"
              >
                <v-list-item-title>{{ med.name }}</v-list-item-title>
                <v-list-item-subtitle>{{ med.quantity }} {{ med.unit ?? 'pills' }}</v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>
      </div>

      <div class="d-flex justify-end ga-2 mt-3">
        <v-btn
          size="x-small"
          variant="text"
          color="secondary"
          @click="activeTemplate = null"
        >
          {{ t('cancel') }}
        </v-btn>
        <v-btn
          size="x-small"
          color="primary"
          variant="flat"
          data-cy="assistant-template-run"
          :disabled="!canSubmit || loading"
          :loading="loading"
          @click="submitTemplate"
        >
          {{ t('assistant.templates.run') }}
        </v-btn>
      </div>
    </v-sheet>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMedicationsStore } from '~/store/medications'
import type { AssistantTemplateId, TemplateExecutionParams } from '~/types/assistant'
import type { Medication } from '~/types/medication'

defineProps<{
    loading?: boolean
}>()

const emit = defineEmits<{
    'run-template': [params: TemplateExecutionParams]
}>()

const { t } = useI18n()
const medicationsStore = useMedicationsStore()

const activeTemplate = ref<AssistantTemplateId | null>(null)
const withinDays = ref(30)
const reminderStatus = ref<'pending' | 'done' | 'all'>('pending')
const stockDirection = ref<'used' | 'added'>('used')
const stockAmount = ref(1)
const stockUnitType = ref<'pills' | 'boxes'>('pills')
const selectedMedicationId = ref<string | null>(null)
const medSearch = ref('')

const menus = reactive({
    days: false,
    status: false,
    direction: false,
    amount: false,
    unit: false,
    med: false,
})

const starters = computed(() => [
    { id: 'expiring' as const, color: 'warning', icon: 'mdi-calendar-alert', label: t('assistant.templates.starters.expiring') },
    { id: 'reminders' as const, color: 'primary', icon: 'mdi-bell-outline', label: t('assistant.templates.starters.reminders') },
    { id: 'updateStock' as const, color: 'success', icon: 'mdi-pill', label: t('assistant.templates.starters.updateStock') },
    { id: 'deleteMedication' as const, color: 'error', icon: 'mdi-delete-outline', label: t('assistant.templates.starters.deleteMedication') },
])

const medications = computed<Medication[]>(() => (medicationsStore.medications ?? []) as Medication[])

const filteredMedications = computed(() => {
    const q = medSearch.value.trim().toLowerCase()
    if (!q) return medications.value
    return medications.value.filter((m) => m.name.toLowerCase().includes(q))
})

const selectedMedication = computed(() =>
    medications.value.find((m) => m.medicationId === selectedMedicationId.value) ?? null
)

const canSubmit = computed(() => {
    if (activeTemplate.value === 'expiring') return withinDays.value >= 1
    if (activeTemplate.value === 'reminders') return true
    if (activeTemplate.value === 'updateStock') {
        return stockAmount.value >= 1 && !!selectedMedication.value
    }
    if (activeTemplate.value === 'deleteMedication') {
        return !!selectedMedication.value
    }
    return false
})

async function selectStarter(id: AssistantTemplateId) {
    activeTemplate.value = activeTemplate.value === id ? null : id
    medSearch.value = ''
    if (activeTemplate.value && medications.value.length === 0) {
        await medicationsStore.initMedications()
    }
}

function submitTemplate() {
    if (!activeTemplate.value || !canSubmit.value) return

    if (activeTemplate.value === 'expiring') {
        emit('run-template', { templateId: 'expiring', withinDays: withinDays.value })
    } else if (activeTemplate.value === 'reminders') {
        emit('run-template', { templateId: 'reminders', status: reminderStatus.value })
    } else if (activeTemplate.value === 'updateStock' && selectedMedicationId.value) {
        emit('run-template', {
            templateId: 'updateStock',
            direction: stockDirection.value,
            amount: stockAmount.value,
            unitType: stockUnitType.value,
            medicationId: selectedMedicationId.value,
        })
    } else if (activeTemplate.value === 'deleteMedication' && selectedMedicationId.value) {
        emit('run-template', {
            templateId: 'deleteMedication',
            medicationId: selectedMedicationId.value,
        })
    }
    activeTemplate.value = null
}
</script>

<style scoped>
.template-sentence-box {
  background-color: rgba(var(--v-theme-primary), 0.06);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
</style>
