<template>
  <!-- Desktop Layout -->
  <v-dialog
    v-if="$device.isDesktop"
    v-model="isActive"
    :persistent="isPersistent"
    :scrim="scrim"
    width="550"
    content-class="elevation-0"
    data-cy="create-medication-dialog"
    @keydown.esc="cancelAndClose"
  >
    <v-card class="mypills-card rounded-xl pa-6" elevation="8">
      <!-- Header -->
      <div class="d-flex flex-column align-center text-center mb-6">
        <v-avatar
          color="primary"
          variant="tonal"
          size="56"
          rounded="xl"
          class="mb-3"
        >
          <v-icon icon="mdi-pill" size="30"/>
        </v-avatar>
        <v-card-title class="text-h5 font-weight-bold pt-0 pb-1">
          {{ t('dialogCreate.title') }}
        </v-card-title>
        <div class="text-body-2 text-medium-emphasis">
          {{ t('dialogCreate.subtitle') }}
        </div>
      </div>

      <v-card-text class="pa-0">
        <div class="d-flex flex-column gap-4">
          <!-- Medication Name with Scan -->
          <v-combobox
            v-model="medication.name"
            v-model:search="searchQuery"
            v-model:menu="isMenuOpen"
            :items="tunisianMeds"
            :loading="searchLoading"
            item-title="name"
            item-value="id"
            :label="t('dialogCreate.medicationLabel')"
            variant="outlined"
            hide-details="auto"
            rounded="lg"
            class="font-weight-medium"
            data-cy="medication-name-input"
            :hide-no-data="!searchQuery"
            no-filter
            return-object
            @update:search="onSearchChange"
            @update:model-value="onMedicationSelect"
          >
            <template #no-data>
              <v-list-item data-cy="custom-medication-option" @click="handleCustomName">
                <v-list-item-title>
                  {{ t('dialogCreate.noResults') }} "<strong>{{ searchQuery }}</strong>"
                </v-list-item-title>
                <template #append>
                  <v-icon icon="mdi-plus" color="primary"/>
                </template>
              </v-list-item>
            </template>

            <template #selection="{ item }">
              <v-chip
                v-if="item"
                color="primary"
                size="small"
                class="font-weight-bold"
                closable
                @click:close="medication.name = null"
              >
                <v-icon icon="mdi-pill" class="mr-2" size="14"/>
                {{ getMedSelectionLabel(item) }}
              </v-chip>
            </template>

            <template #item="{ props, item }">
              <v-list-item v-bind="props" :subtitle="getMedSlotItem(item)?.details?.form"/>
            </template>

            <template #append-inner>
              <v-tooltip v-if="selectedCountry === 'FR'" location="top" :text="t('scanner.title')">
                <template #activator="{ props }">
                  <v-btn
                    v-bind="props"
                    icon="mdi-barcode-scan"
                    variant="tonal"
                    color="primary"
                    size="small"
                    class="ms-1"
                    data-cy="scan-barcode-button"
                    @click="isScannerOpen = true"
                  />
                </template>
              </v-tooltip>
            </template>
          </v-combobox>

          <v-menu
            v-model="dateMenuIsOpen"
            :close-on-content-click="false"
            transition="scale-transition"
            min-width="auto"
            location="center"
          >
            <template #activator="{ props }">
              <v-text-field
                v-bind="props"
                :model-value="formatDate(medication.expiryDate)"
                :label="t('dialogCreate.choose-date-title')"
                variant="outlined"
                color="primary"
                hide-details="auto"
                rounded="lg"
                prepend-inner-icon="mdi-calendar-blank"
                readonly
                loading
                data-cy="expiry-date-input"
                class="font-weight-medium cursor-pointer elegant-input"
              >
                <template #loader>
                  <v-progress-linear
                    :active="searchLoading"
                    color="primary"
                    height="2"
                    indeterminate
                  />
                </template>
              </v-text-field>
            </template>
            <v-date-picker
              :view-mode="viewMode"
              elevation="4"
              :min="new Date()"
              :max="new Date(new Date().getFullYear() + 17, 11, 31)"
              :year="selectedYear"
              hide-header
              rounded="lg"
              style="color: rgb(var(--v-theme-primary)) !important"
              @update:model-value="dateMenuIsOpen = false"
              @update:year="updateYear"
              @update:view-mode="updateViewMode"
              @update:month="updateMonth"
            />
          </v-menu>

          <!-- Unit Toggle (Pills vs ml) -->
          <v-btn-toggle
            v-model="medication.unit"
            mandatory
            color="primary"
            variant="outlined"
            density="compact"
            rounded="pill"
            class="w-100 d-flex"
            data-cy="unit-toggle"
          >
            <v-btn value="pills" class="flex-grow-1 text-capitalize font-weight-bold" prepend-icon="mdi-pill">
              {{ t('dialogCreate.unitPills') }}
            </v-btn>
            <v-btn value="ml" class="flex-grow-1 text-none font-weight-bold" prepend-icon="mdi-flask-outline">
              {{ t('meds.ml') }}
            </v-btn>
          </v-btn-toggle>

          <!-- Quantity -->
          <v-row>
            <v-col cols="6">
              <v-text-field
                v-model.number="medication.numberOfBoxes"
                :label="medication.unit === 'ml' ? t('dialogCreate.bottles') : t('dialogCreate.packages')"
                type="number"
                min="1"
                variant="outlined"
                color="primary"
                hide-details="auto"
                rounded="lg"
                prepend-inner-icon="mdi-package-variant-closed"
                data-cy="packages-input"
                class="font-weight-medium elegant-input"
              />
            </v-col>
            <v-col cols="6">
              <v-text-field
                ref="desktopUnitsInputRef"
                v-model.number="medication.unitsPerBox"
                :label="medication.unit === 'ml' ? t('dialogCreate.mlPerBottle') : t('dialogCreate.pillsPerBox')"
                type="number"
                min="1"
                variant="outlined"
                color="primary"
                hide-details="auto"
                rounded="lg"
                :prepend-inner-icon="medication.unit === 'ml' ? 'mdi-flask-outline' : 'mdi-pill'"
                data-cy="pills-per-box-input"
                class="font-weight-medium elegant-input"
              />
            </v-col>
          </v-row>
          <div class="text-caption text-medium-emphasis text-center">
            {{ t('dialogCreate.total') }} <strong>{{ medication.quantity }}</strong> {{ medication.unit === 'ml' ? t('meds.ml') : t('meds.pills', medication.quantity) }}
          </div>
        </div>
      </v-card-text>

      <!-- Actions -->
      <v-card-actions class="w-100 justify-center pt-8 gap-3 px-0">
        <v-btn
          variant="outlined"
          size="large"
          color="grey-darken-1"
          class="flex-grow-1 text-capitalize font-weight-bold"
          height="48"
          @click="cancelAndClose"
        >
          {{ t('cancel') }}
        </v-btn>

        <v-btn
          color="primary"
          variant="flat"
          size="large"
          class="flex-grow-1 text-capitalize font-weight-bold"
          height="48"
          :loading="loading"
          :disabled="!medication.name"
          data-cy="confirm-create-button"
          @click="onConfirmClick"
        >
          {{ t('confirm') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>


  <!-- Mobile Layout (Bottom Sheet) -->
  <v-dialog
    v-else
    v-model="isActive"
    :persistent="isPersistent"
    :scrim="scrim"
    color="transparent"
    width="100%"
    class="align-end ma-0"
    @keydown.esc="cancelAndClose"
  >
    <v-card class="rounded-t-xl pa-5 pb-8" elevation="0">
      <div class="d-flex flex-column align-center text-center mb-6">
        <!-- Drag Handle -->
        <v-sheet
          color="grey-lighten-2"
          height="4"
          width="40"
          class="rounded-pill mb-6"
        />

        <v-avatar color="primary-lighten-5" size="56" class="mb-3">
          <v-icon icon="mdi-pill" color="primary" size="48"/>
        </v-avatar>

        <h3 class="text-h6 font-weight-bold mb-1">
          {{ t('dialogCreate.title') }}
        </h3>
        <div class="text-body-2 text-medium-emphasis">
          {{ t('dialogCreate.subtitle') }}
        </div>
      </div>

      <div class="d-flex flex-column gap-4 mb-6">
        <!-- Medication Name -->
        <v-combobox
          v-model="medication.name"
          v-model:search="searchQuery"
          v-model:menu="isMenuOpen"
          :items="tunisianMeds"
          :loading="searchLoading"
          item-title="name"
          item-value="id"
          :label="t('dialogCreate.medicationLabel')"
          variant="outlined"
          hide-details="auto"
          rounded="lg"
          class="font-weight-medium"
          :hide-no-data="!searchQuery"
          no-filter
          return-object
          @update:search="onSearchChange"
          @update:model-value="onMedicationSelect"
        >
          <template #no-data>
            <v-list-item data-cy="custom-medication-option" @click="handleCustomName">
              <v-list-item-title>
                {{ t('dialogCreate.noResults') }} "<strong>{{ searchQuery }}</strong>"
              </v-list-item-title>
              <template #append>
                <v-icon icon="mdi-plus" color="primary"/>
              </template>
            </v-list-item>
          </template>

          <template #selection="{ item }">
            <v-chip
              v-if="item"
              color="primary"
              size="small"
              class="font-weight-bold"
              closable
              @click:close="medication.name = null"
            >
              <v-icon icon="mdi-pill" class="mr-2" size="14"/>
              {{ getMedSelectionLabel(item) }}
            </v-chip>
          </template>

          <template #item="{ props, item }">
            <v-list-item v-bind="props" :subtitle="getMedSlotItem(item)?.details?.form"/>
          </template>

          <template #append-inner>
            <v-tooltip v-if="selectedCountry === 'FR'" location="top" :text="t('scanner.title')">
              <template #activator="{ props }">
                <v-btn
                  v-bind="props"
                  icon="mdi-barcode-scan"
                  variant="tonal"
                  color="primary"
                  size="small"
                  class="ms-1"
                  data-cy="scan-barcode-button"
                  @click="isScannerOpen = true"
                />
              </template>
            </v-tooltip>
          </template>
        </v-combobox>

        <!-- Expiry Date -->
        <v-menu
          v-model="dateMenuIsOpen"
          :close-on-content-click="false"
          transition="scale-transition"
          min-width="auto"
          location="center"
        >
          <template #activator="{ props }">
            <v-text-field
              v-bind="props"
              :model-value="formatDate(medication.expiryDate)"
              :label="t('dialogCreate.choose-date-title')"
              variant="outlined"
              color="primary"
              hide-details="auto"
              rounded="lg"
              prepend-inner-icon="mdi-calendar-blank"
              readonly
              loading
              class="font-weight-medium cursor-pointer"
            >
              <template #loader>
                <v-progress-linear
                  :active="searchLoading"
                  color="primary"
                  height="2"
                  indeterminate
                />
              </template>
            </v-text-field>
          </template>
          <v-date-picker
            :view-mode="viewMode"
            elevation="4"
            :min="new Date()"
            :max="new Date(new Date().getFullYear() + 17, 11, 31)"
            :year="selectedYear"
            hide-header
            rounded="lg"
            style="color: rgb(var(--v-theme-primary)) !important"
            @update:model-value="dateMenuIsOpen = false"
            @update:year="updateYear"
            @update:view-mode="updateViewMode"
            @update:month="updateMonth"
          />
        </v-menu>

        <!-- Unit Toggle (Pills vs ml) -->
        <v-btn-toggle
          v-model="medication.unit"
          mandatory
          color="primary"
          variant="outlined"
          density="compact"
          rounded="pill"
          class="w-100 d-flex"
          data-cy="unit-toggle-mobile"
        >
          <v-btn value="pills" class="flex-grow-1 text-capitalize font-weight-bold" prepend-icon="mdi-pill">
            {{ t('dialogCreate.unitPills') }}
          </v-btn>
          <v-btn value="ml" class="flex-grow-1 text-none font-weight-bold" prepend-icon="mdi-flask-outline">
            {{ t('meds.ml') }}
          </v-btn>
        </v-btn-toggle>

        <!-- Quantity -->
        <v-row>
          <v-col cols="6">
            <v-text-field
              v-model.number="medication.numberOfBoxes"
              :label="medication.unit === 'ml' ? t('dialogCreate.bottles') : t('dialogCreate.packages')"
              type="number"
              min="1"
              variant="outlined"
              color="primary"
              hide-details="auto"
              rounded="lg"
              prepend-inner-icon="mdi-package-variant-closed"
              data-cy="packages-input-mobile"
              class="font-weight-medium elegant-input"
            />
          </v-col>
          <v-col cols="6">
            <v-text-field
              ref="mobileUnitsInputRef"
              v-model.number="medication.unitsPerBox"
              :label="medication.unit === 'ml' ? t('dialogCreate.mlPerBottle') : t('dialogCreate.pillsPerBox')"
              type="number"
              min="1"
              variant="outlined"
              color="primary"
              hide-details="auto"
              rounded="lg"
              :prepend-inner-icon="medication.unit === 'ml' ? 'mdi-flask-outline' : 'mdi-pill'"
              data-cy="pills-per-box-input-mobile"
              class="font-weight-medium elegant-input"
            />
          </v-col>
        </v-row>
        <div class="text-caption text-medium-emphasis text-center">
          {{ t('dialogCreate.total') }} <strong>{{ medication.quantity }}</strong> {{ medication.unit === 'ml' ? t('meds.ml') : t('meds.pills', medication.quantity) }}
        </div>
      </div>

      <!-- Mobile Actions -->
      <div class="d-flex flex-column w-100 gap-3">
        <v-btn
          block
          color="primary"
          variant="flat"
          size="x-large"
          class="text-capitalize font-weight-bold rounded-lg"
          :loading="loading"
          :disabled="!medication.name"
          data-cy="confirm-create-button"
          @click="onConfirmClick"
        >
          {{ t('confirm') }}
        </v-btn>

        <v-btn
          block
          variant="text"
          size="large"
          color="grey-darken-1"
          class="text-capitalize font-weight-bold mt-2"
          @click="cancelAndClose"
        >
          {{ t('cancel') }}
        </v-btn>
      </div>
    </v-card>
  </v-dialog>

  <!-- Scanner Dialog -->
  <ScannerDialog v-model="isScannerOpen" @detect="onBarcodeDetected"/>
</template>

<script lang="ts" setup>
import { useI18n } from 'vue-i18n'
import { useMedicationsStore } from '~/store/medications'
import { useBarcodeParser } from '~/composables/useBarcodeParser'
import { useQueueToast, type QueueToastType } from '~/composables/useQueueToast'
import type { Medication } from '~/types/medication'
import { format } from 'date-fns'
import { fr, enUS } from 'date-fns/locale'
import ScannerDialog from '~/components/molecules/ScannerDialog.vue'
import DuplicateConfirmDialog from '~/components/molecules/DuplicateConfirmDialog.vue'
import type { Country } from '~/types/country'
import { useTunisianMedicationsStore } from '~/store/tunisian_medications'
import type { GetMedicationDetailsResponse } from '~/types/api'

const { t, locale } = useI18n()
const { $device, $open } = useNuxtApp()

const locales: Record<string, any> = { en: enUS, fr: fr }

const isActive = ref(true)
const loading = ref(false)

const dateMenuIsOpen = ref(false)
const isScannerOpen = ref(false)
const isMenuOpen = ref(false)
const desktopUnitsInputRef = ref<{ focus?: () => void } | null>(null)
const mobileUnitsInputRef = ref<{ focus?: () => void } | null>(null)

const searchLoading = ref(false)
const searchQuery = ref('')

const tunisianMedicationStore = useTunisianMedicationsStore()

const tunisianMeds = ref<GetMedicationDetailsResponse[]>([])

const getMedSlotItem = (slotItem: unknown): GetMedicationDetailsResponse | undefined => {
  if (!slotItem || typeof slotItem !== 'object') return undefined
  const candidate = slotItem as Record<string, unknown>
  return (candidate.raw ?? candidate) as GetMedicationDetailsResponse
}

const getMedSelectionLabel = (slotItem: unknown): string => {
  if (typeof slotItem === 'string') return slotItem
  const med = getMedSlotItem(slotItem)
  return med?.name ?? (slotItem as { title?: string })?.title ?? ''
}

const { addToast } = useQueueToast()

const { close, createMedication, userUid, email, medications, selectedCountry } = defineProps<{
  close: (value: QueueToastType) => void
  isPersistent: boolean
  scrim: boolean
  createMedication: (medication: Medication) => Promise<void>
  userUid: string
  email: string
  medications: Medication[],
  selectedCountry: Country,
}>()

const medication = ref<Omit<Medication, 'name'> & { name: string | null }>({
  expiryDate: new Date(),
  uid: userUid,
  status: 'valid',
  quantity: 1,
  unitsPerBox: 1,
  numberOfBoxes: 1,
  unit: 'pills',
  name: null,
  bareCode: '',
  medicationId: crypto.randomUUID(),
  image: 'pill-1',
  email,
  createdAt: new Date(),
  updatedAt: new Date(),
})

// Update quantity whenever boxes or units change
watch(
  () => [medication.value.numberOfBoxes, medication.value.unitsPerBox],
  ([boxes, units]) => {
    if (boxes && units) {
       medication.value.quantity = (boxes as number) * (units as number)
    }
  }
)

const selectedYear = ref(new Date().getFullYear())
const selectedMonth = ref(new Date().getMonth())
const viewMode = ref<'month' | 'months' | 'year'>('year')

watch(dateMenuIsOpen, (open) => {
  if (open) {
    viewMode.value = 'year'
  }
})

const updateViewMode = (mode: 'month' | 'months' | 'year') => {
  viewMode.value = mode === 'year' ? 'year' : 'months'
}

const updateYear = (year: number) => {
  selectedYear.value = year
}

const updateMonth = (month: number) => {
  selectedMonth.value = month
  dateMenuIsOpen.value = false
  medication.value.expiryDate = new Date(selectedYear.value, selectedMonth.value)
}

const formatDate = (date: Date | string) => {
  if (!date) return ''
  return format(new Date(date), 'MMMM yyyy', { locale: locales[locale.value] || enUS })
}

// Barcode Handling
const onBarcodeDetected = async (code: string) => {
  searchLoading.value = true
  try {
    // 1. Parse Code
    const { parseBarcode } = useBarcodeParser()
    const { cip13, expiryDate } = parseBarcode(code)

    if (expiryDate) {
      medication.value.expiryDate = expiryDate
      const year = expiryDate.getFullYear()
      const month = expiryDate.getMonth()

      // Sync picker internal state if needed
      selectedYear.value = year
      selectedMonth.value = month
    }

    if (!cip13) {
      console.warn('No valid CIP13 found in code:', code)
      medication.value.bareCode = ''
      addToast('error', t('scanner.invalid_barcode_message'))
      return
    }

    medication.value.bareCode = cip13

    // 2. Call Backend via Store
    const medicationsStore = useMedicationsStore()
    const data = await medicationsStore.getMedicationDetails(cip13)

    if (!data) {
      console.warn('Backend lookup failed: No data returned')
      addToast('error', t('scanner.not_found_message'))
    } else {
      medication.value.name = data.name
      medication.value.details = data.details

      // 3. Set unit and quantity details FIRST so they are available for duplicate check/increment
      const scannedUnit = data.details?.unit ?? 'pills'
      const scannedQuantity = data.details?.quantity || 1

      medication.value.unit = scannedUnit
      medication.value.unitsPerBox = scannedQuantity
      medication.value.numberOfBoxes = 1
      medication.value.quantity = scannedQuantity

      // 4. Check for duplicate medication
      const duplicate = medicationsStore.findDuplicateMedication(
          medications,
          data.name,
          medication.value.expiryDate,
          scannedUnit
      )

      if (duplicate) {
        // Duplicate found - show confirmation dialog
        const result = await $open<string>(DuplicateConfirmDialog, {
          scrim: true,
          isPersistent: true,
          medicationName: data.name,
          expiryDate: medication.value.expiryDate
        })

        if (result === 'increment') {
          // Increment by the quantity of the scanned/selected medication (e.g., 30 or 60 ml)
          try {
            await medicationsStore.incrementPills(duplicate, medication.value.quantity)
            close('success')
          } catch (incrementError) {
            console.error('Duplicate increment error:', incrementError)
            addToast('error', t('error'))
            return
          }
        } else {
          medication.value.name = null
          medication.value.bareCode = ''
          medication.value.expiryDate = new Date()
          medication.value.unit = 'pills'
          // Reset quantity fields if canceled? Or leave them as is since name is cleared
        }
      } else if (scannedUnit === 'ml' && scannedQuantity <= 1) {
        isScannerOpen.value = false
        await nextTick()
        const inputRef = $device.isDesktop ? desktopUnitsInputRef.value : mobileUnitsInputRef.value
        inputRef?.focus?.()
      } else {
        await performCreation()
      }
    }
  } catch (e: any) {
    console.error('Barcode lookup error:', e)
    const code = e?.code
    if (code === 'functions/not-found') {
      addToast('error', t('scanner.not_found_message'))
    } else if (code === 'functions/invalid-argument') {
      medication.value.bareCode = ''
      addToast('error', t('scanner.invalid_barcode_message'))
    } else {
      addToast('error', t('scanner.external_api_error_message'))
    }
  } finally {
    searchLoading.value = false
    isScannerOpen.value = false
  }
}

const performCreation = async () => {
  if (!medication.value.name) return
  medication.value.expiryDate = new Date(medication.value.expiryDate)
  try {
    loading.value = true
    medication.value.quantity = Number(medication.value.quantity)
    await createMedication({
      ...medication.value,
      name: medication.value.name,
    })
    loading.value = false
    close('success')
  } catch (e) {
    console.error('Medication creation error:', e)
    loading.value = false
    addToast('error', t('error'))
  }
}

const onConfirmClick = async () => {
  await performCreation()
}

const cancelAndClose = () => close('canceled')

const debouncer = useDebounceFn(async (query: string) => {
  if (!query || query.length < 2) {
    tunisianMeds.value = []
    return
  }
  tunisianMeds.value = await tunisianMedicationStore.searchTunisianMedications(query)
}, 200)

const onSearchChange = (query: string) => {
  if (query) {
    debouncer(query)
  }
}

const handleCustomName = () => {
  if (!searchQuery.value) return
  medication.value.name = searchQuery.value
  medication.value.details = undefined
  tunisianMeds.value = []
  isMenuOpen.value = false
}

const onMedicationSelect = (val: any) => {
  if (!val) return

  if (typeof val === 'object' && val.name) {
    medication.value.name = val.name
    medication.value.details = val.details

    const selectedUnit = val.details?.unit ?? 'pills'
    const selectedQty = val.details?.quantity || 1
    medication.value.unit = selectedUnit
    medication.value.unitsPerBox = selectedQty
    medication.value.numberOfBoxes = 1
    // Quantity update handled by watcher

    if (selectedUnit === 'ml' && selectedQty <= 1) {
      nextTick(() => {
        const inputRef = $device.isDesktop ? desktopUnitsInputRef.value : mobileUnitsInputRef.value
        inputRef?.focus?.()
      })
    }
  } else if (typeof val === 'string') {
    medication.value.name = val
    medication.value.details = undefined
  }
}
</script>

<style scoped>
.gap-4 {
  gap: 16px;
}

.gap-3 {
  gap: 12px;
}

:deep(.v-field__input) {
  padding-top: 10px;
  padding-bottom: 10px;
  min-height: 56px;
}

:deep(.v-combobox__menu-icon) {
  display: none !important;
}
</style>