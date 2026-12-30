<template>
  <div class="w-100 d-flex justify-center align-center position-relative">
    <div v-if="!isMobile" class="desktop-header">
      <v-sheet color="transparent" class="d-flex align-center justify-space-between" width="100%">
        <!-- Left Side: Discovery -->
        <AtomsSearchInput
          :model-value="searchQuery"
          :label="t('search')"
          class="search-input-desktop"
          @update:model-value="$emit('update:searchQuery', $event)"
        />

        <!-- Right Side: Actions & Controls -->
        <div class="d-flex align-center">
          <AtomsSortToggleButton
            v-if="sortBy"
            :sort-order="sortOrder"
            color="primary"
            size="small"
            class="mr-4"
            @toggle="$emit('toggleSortOrder')"
          />
          
          <MoleculesSortMenu
            :sort-by="sortBy"
            :sort-order="sortOrder"
            :sort-options="sortOptions"
            @update:sort-by="$emit('update:sortBy', $event)"
            @clear="$emit('update:sortBy', null)"
          />


          <v-btn-toggle
            :model-value="viewType"
            mandatory
            color="primary"
            variant="outlined"
            density="comfortable"
            rounded="pill"
            class="ml-4 view-toggle"
            @update:model-value="handleViewTypeUpdate"
          >
            <v-btn value="grid" icon="mdi-view-grid-outline" />
            <v-btn value="table" icon="mdi-view-list" />
          </v-btn-toggle>

          <v-btn
            color="primary"
            variant="flat"
            rounded="pill"
            height="44"
            prepend-icon="mdi-plus"
            class="ml-4 text-none font-weight-semibold px-5 add-med-btn"
            data-cy="add-medication-button"
            @click="$emit('addMedication')"
          >
            {{ t('actions.addMedication') }}
          </v-btn>
          
        </div>
      </v-sheet>
    </div>

    <!-- Mobile Layout -->
    <div v-else class="w-100 mb-3">
      <div class="d-flex align-center">
        <AtomsSearchInput
          :model-value="searchQuery"
          :label="t('search')"
          class="flex-grow-1"
          @update:model-value="$emit('update:searchQuery', $event)"
        />
        
        <v-btn
          icon="'mdi-sort'"
          variant="outlined"
          color="primary"
          class="ml-2"
          @click="sortSheetOpen = true"
        >
          <v-icon v-if="sortBy" :icon="currentSortIcon"/>
          <v-icon v-else icon="mdi-sort"/>
        </v-btn>
        
        <AtomsSortToggleButton
          v-if="sortBy"
          :sort-order="sortOrder"
          variant="outlined"
          color="primary"
          class="ml-2"
          @toggle="$emit('toggleSortOrder')"
        />

        <v-btn
          icon="mdi-plus"
          variant="flat"
          color="primary"
          class="ml-2"
          data-cy="add-medication-button"
          :aria-label="t('actions.addMedication')"
          @click="$emit('addMedication')"
        />
      </div>
      
      <MoleculesSortBottomSheet
        v-model="sortSheetOpen"
        :sort-by="sortBy"
        :sort-order="sortOrder"
        :sort-options="sortOptions"
        @update:sort-by="$emit('update:sortBy', $event)"
        @toggle-order="$emit('toggleSortOrder')"
        @clear="$emit('update:sortBy', null)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { logEvent } from 'firebase/analytics'

const { t } = useI18n()
const { $analytics } = useNuxtApp()

const { sortBy, sortOptions } = defineProps<{
  searchQuery: string
  sortBy: string | null
  sortOrder: 'asc' | 'desc'
  sortOptions: Array<{ value: string; label: string; icon: string }>
  isMobile: boolean
  viewType: 'grid' | 'table'
}>()

const emit = defineEmits<{
  'update:searchQuery': [value: string]
  'update:sortBy': [value: string | null]
  'update:viewType': [value: 'grid' | 'table']
  'toggleSortOrder': []
  'addMedication': []
}>()

const sortSheetOpen = ref(false)

const handleViewTypeUpdate = (value: any) => {
  const newViewType = value as 'grid' | 'table'
  emit('update:viewType', newViewType)
  
  if ($analytics) {
    logEvent($analytics, 'change_view_type', {
      view_type: newViewType
    })
  }
}

const currentSortIcon = computed(() => {
  if (!sortBy) return 'mdi-sort'
  const option = sortOptions.find(opt => opt.value === sortBy)
  return option?.icon || 'mdi-sort'
})
</script>

<style scoped>
.desktop-header {
  width: 100%;
  margin-bottom: 1rem;
}

.search-input-desktop {
  max-width: 600px;
  flex-grow: 1;
  flex-shrink: 1;
}

.search-field-centered {
  transition: all 0.3s ease;
}


.view-toggle {
   transition: all 0.3s ease;
  text-transform: none;
  font-weight: 600;
  letter-spacing: 0.3px;
}
.view-toggle :deep(.v-btn--active) {
  background-color: rgb(var(--v-theme-primary)) !important;
  color: rgb(var(--v-theme-on-primary)) !important;
}

.view-toggle:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 24px rgba(var(--v-theme-primary), 0.35) !important;
}
.add-med-btn {
  letter-spacing: 0 !important;
}
</style>
