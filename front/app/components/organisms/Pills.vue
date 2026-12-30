<template>
  <Transition name="pills-fade" mode="out-in">
    <v-sheet
      v-if="medicationLoading"
      key="loading"
      width="100%"
      height="100%"
    >
      <MoleculesMedicationsSkeletonLoader/>
    </v-sheet>

    <v-sheet
      v-else
      key="loaded"
      width="100%"
      height="calc(100vh - 64px)"
      color="transparent"
      class="d-flex flex-column align-center overflow-hidden pa-4 pa-sm-6"
    >
      <div class="w-100 flex-shrink-0" style="max-width: 1200px;">
        <MoleculesMedicationsSearchSort
          v-model:search-query="searchQuery"
          v-model:sort-by="sortBy"
          v-model:view-type="viewType"
          :sort-order="sortOrder"
          :sort-options="sortOptions"
          :is-mobile="isMobileViewport"
          @toggle-sort-order="toggleSortOrder"
          @add-medication="openAddMedicationDialog"
        />
      </div>

      <div class="w-100 flex-grow-1 overflow-hidden d-flex flex-column" style="max-width: 1200px;">
        <MoleculesMedicationsTabs
          v-model="tab"
          :view-type="viewType"
          :all-medication="allMedication"
          :valid-medication="validMedication"
          :expired-medication="expiredMedication"
          :suppress-transitions="suppressGridTransitions"
          @increment-pills="(med, amount, done) => $emit('increment-pills', med, amount, done)"
          @decrement-pills="(med, amount, done) => $emit('decrement-pills', med, amount, done)"
          @delete-pills="(med, done) => $emit('delete-pills', med, done)"
          @update-medication-name="(med, name, done) => $emit('update-medication-name', med, name, done)"
        />
      </div>
    </v-sheet>
  </Transition>
</template>

<script setup lang="ts">
import type { Medication } from '~/types/medication'
import { useDisplay } from 'vuetify'
import { useI18n } from 'vue-i18n'
import { getCurrentUser } from 'vuefire'
import CreateMedicationDialog from '~/components/molecules/medications/CreateMedicationDialog.vue'
import { useMedicationsStore } from '~/store/medications'
import { useCountryStore } from '~/store/country'
import type { ToastType } from '~/composables/openToast'

const { t } = useI18n()
const { smAndDown } = useDisplay()
const { $device, $open } = useNuxtApp()
const medicationStore = useMedicationsStore()
const { selectedCountry } = storeToRefs(useCountryStore())
const isMobileViewport = computed(() => smAndDown.value || $device.isMobile)

const { medications } = defineProps<{
  medications: Medication[] | undefined
  medicationLoading: boolean
}>()

defineEmits<{
  (e: 'create-medication', medication: Medication): void
  (e: 'increment-pills', medication: Medication, amount: number, done: () => void): void
  (e: 'decrement-pills', medication: Medication, amount: number, done: () => void): void
  (e: 'delete-pills', medication: Medication, done: () => void): void
  (e: 'update-medication-name', medication: Medication, newName: string, done: () => void): void
}>()

const searchQuery = ref('')
const viewType = ref<'grid' | 'table'>('grid')
const sortBy = ref<'name' | 'expiryDate' | 'quantity' | null>(null)
const sortOrder = ref<'asc' | 'desc'>('asc')
const tab = ref<string>('all')
const suppressGridTransitions = ref(false)

watch([searchQuery, sortBy, sortOrder], async () => {
  suppressGridTransitions.value = true
  await nextTick()
  if (typeof requestAnimationFrame !== 'undefined') {
    requestAnimationFrame(() => {
      suppressGridTransitions.value = false
    })
  } else {
    suppressGridTransitions.value = false
  }
})

const sortOptions = [
  { value: 'name' as const, label: 'sort.name', icon: 'mdi-alphabetical' },
  { value: 'expiryDate' as const, label: 'sort.expiryDate', icon: 'mdi-calendar-clock' },
  { value: 'quantity' as const, label: 'sort.quantity', icon: 'mdi-counter' }
]

const toggleSortOrder = () => {
  sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
}

const openAddMedicationDialog = async () => {
  const user = await getCurrentUser()
  if (!user?.uid) return
  const toastType = await $open<ToastType>(CreateMedicationDialog, {
    scrim: true,
    isPersistent: true,
    createMedication: async (med: Medication) => {
      await medicationStore.createMedication(med)
    },
    userUid: user.uid,
    email: user.email ?? '',
    medications: medications ?? [],
    selectedCountry: selectedCountry.value ?? 'OTHER',
  })
  if (toastType && toastType !== 'canceled') openToast(toastType, t(toastType))
}

const sortMedications = (meds: Medication[]) => {
  if (!sortBy.value) return meds
  return [...meds].sort((a, b) => {
    let comparison = 0
    switch (sortBy.value) {
      case 'name':
        comparison = a.name.localeCompare(b.name)
        break
      case 'expiryDate': {
        const getDateValue = (v: any) => v?.toDate?.()?.getTime() ?? new Date(v).getTime()
        comparison = getDateValue(a.expiryDate) - getDateValue(b.expiryDate)
        break
      }
      case 'quantity':
        comparison = a.quantity - b.quantity
        break
    }
    return sortOrder.value === 'asc' ? comparison : -comparison
  })
}

const filterAndSort = (meds: Medication[]) => {
  const query = searchQuery.value.toLowerCase()
  const filtered = meds.filter(m => m.name.toLowerCase().includes(query))
  return sortMedications(filtered)
}

const validMedication = computed(() => filterAndSort(medications?.filter(m => m.status === 'valid') ?? []))
const expiredMedication = computed(() => filterAndSort(medications?.filter(m => m.status === 'expired') ?? []))
const allMedication = computed(() => filterAndSort(medications ?? []))
</script>