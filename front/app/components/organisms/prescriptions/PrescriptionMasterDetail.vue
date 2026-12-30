<template>
  <div>
    <!-- Desktop Master-Detail Split -->
    <div v-if="!isMobileViewport" class="master-detail-grid">
      <aside class="folder-sidebar">
        <v-card elevation="0" rounded="xl" class="folder-sidebar-card pa-2">
          <div class="px-3 pt-2 pb-2 text-caption font-weight-bold text-medium-emphasis">
            {{ t('prescriptions.folders') }}
          </div>
          <v-list
            density="comfortable"
            nav
            bg-color="transparent"
            class="pa-0"
          >
            <v-list-item
              rounded="lg"
              :active="selectedFolder === ALL_KEY"
              color="primary"
              class="mb-1"
              @click="selectedFolder = ALL_KEY"
            >
              <template #prepend>
                <v-icon icon="mdi-folder-multiple-outline" size="20" class="mr-1" />
              </template>
              <v-list-item-title class="font-weight-semibold text-body-2">
                {{ t('prescriptions.allDocuments') }}
              </v-list-item-title>
              <template #append>
                <v-badge
                  :content="allDocs.length"
                  :color="selectedFolder === ALL_KEY ? 'primary' : 'grey'"
                  inline
                />
              </template>
            </v-list-item>

            <v-list-item
              v-for="folder in visibleFolders"
              :key="folder"
              rounded="lg"
              :active="selectedFolder === folder"
              color="primary"
              class="mb-1"
              @click="selectedFolder = folder"
            >
              <template #prepend>
                <v-icon
                  :icon="selectedFolder === folder ? 'mdi-folder-open-outline' : 'mdi-folder-outline'"
                  size="20"
                  class="mr-2"
                />
              </template>
              <v-list-item-title class="font-weight-semibold text-body-2 text-truncate">
                {{ folder }}
              </v-list-item-title>
              <template #append>
                <div class="d-flex align-center ga-1">
                  <v-badge
                    :content="getDocs(folder).length"
                    :color="selectedFolder === folder ? 'primary' : 'grey'"
                    inline
                  />
                  <v-menu location="bottom end">
                    <template #activator="{ props: menuProps }">
                      <v-btn
                        v-bind="menuProps"
                        icon="mdi-dots-vertical"
                        variant="text"
                        size="x-small"
                        color="medium-emphasis"
                        :aria-label="folder"
                        @click.stop
                      />
                    </template>
                    <v-list density="compact" rounded="lg">
                      <v-list-item
                        prepend-icon="mdi-pencil-outline"
                        :title="t('prescriptions.renameFolder')"
                        @click="openRenameFolderDialog(folder)"
                      />
                      <v-list-item
                        prepend-icon="mdi-delete-outline"
                        :title="t('prescriptions.deleteFolder')"
                        base-color="error"
                        @click="$emit('deleteFolder', folder)"
                      />
                    </v-list>
                  </v-menu>
                </div>
              </template>
            </v-list-item>
          </v-list>
        </v-card>
      </aside>

      <section class="min-w-0">
        <v-row>
          <v-col
            v-for="doc in displayedDocs"
            :key="doc.id"
            cols="12"
            sm="6"
            lg="4"
          >
            <MoleculesPrescriptionsDocumentCard
              :doc="doc"
              :formatted-date="formatDate(doc.uploadedAt)"
              :show-folder-tag="selectedFolder === ALL_KEY"
              @view="(url) => $emit('view', url)"
              @delete="(d) => $emit('deleteDoc', d)"
              @rename="(d, newN, done) => $emit('renameDoc', d, newN, done)"
              @share="(d) => $emit('shareDoc', d)"
            />
          </v-col>
        </v-row>
      </section>
    </div>

    <!-- Mobile Folder Drilldown -->
    <div v-else>
      <template v-if="mobileView === 'folders' && !hasSearch">
        <v-card elevation="0" rounded="xl" class="mypills-card pa-2">
          <v-list
            density="comfortable"
            nav
            bg-color="transparent"
            class="pa-0"
          >
            <v-list-item
              rounded="lg"
              class="mb-1"
              min-height="54"
              @click="openMobileFolder(ALL_KEY)"
            >
              <template #prepend>
                <v-avatar
                  color="primary"
                  variant="tonal"
                  size="36"
                  rounded="lg"
                  class="mr-3"
                >
                  <v-icon icon="mdi-folder-multiple-outline" size="20" />
                </v-avatar>
              </template>
              <v-list-item-title class="font-weight-semibold">
                {{ t('prescriptions.allDocuments') }}
              </v-list-item-title>
              <template #append>
                <v-badge
                  :content="allDocs.length"
                  color="primary"
                  inline
                  class="mr-1"
                />
                <v-icon icon="mdi-chevron-right" size="20" color="medium-emphasis" />
              </template>
            </v-list-item>

            <v-divider class="my-1 border-opacity-50" />

            <v-list-item
              v-for="folder in visibleFolders"
              :key="folder"
              rounded="lg"
              class="mb-1"
              min-height="54"
              @click="openMobileFolder(folder)"
            >
              <template #prepend>
                <v-avatar
                  color="primary"
                  variant="tonal"
                  size="36"
                  rounded="lg"
                  class="mr-3"
                >
                  <v-icon icon="mdi-folder-outline" size="20" />
                </v-avatar>
              </template>
              <v-list-item-title class="font-weight-semibold text-truncate">
                {{ folder }}
              </v-list-item-title>
              <template #append>
                <div class="d-flex align-center ga-1">
                  <v-badge :content="getDocs(folder).length" color="grey" inline />
                  <v-menu location="bottom end">
                    <template #activator="{ props: menuProps }">
                      <v-btn
                        v-bind="menuProps"
                        icon="mdi-dots-vertical"
                        variant="text"
                        size="small"
                        color="medium-emphasis"
                        :aria-label="folder"
                        @click.stop
                      />
                    </template>
                    <v-list density="compact" rounded="lg">
                      <v-list-item
                        prepend-icon="mdi-pencil-outline"
                        :title="t('prescriptions.renameFolder')"
                        @click="openRenameFolderDialog(folder)"
                      />
                      <v-list-item
                        prepend-icon="mdi-delete-outline"
                        :title="t('prescriptions.deleteFolder')"
                        base-color="error"
                        @click="$emit('deleteFolder', folder)"
                      />
                    </v-list>
                  </v-menu>
                  <v-icon icon="mdi-chevron-right" size="20" color="medium-emphasis" />
                </div>
              </template>
            </v-list-item>
          </v-list>
        </v-card>
      </template>

      <template v-else>
        <div class="d-flex align-center justify-space-between mb-3">
          <v-btn
            v-if="!hasSearch"
            variant="text"
            color="primary"
            prepend-icon="mdi-arrow-left"
            class="text-none font-weight-semibold px-2 mobile-back-btn"
            @click="mobileView = 'folders'"
          >
            {{ t('prescriptions.backToFolders') }}
          </v-btn>
          <span v-else class="text-subtitle-2 font-weight-bold text-medium-emphasis">
            {{ t('prescriptions.allDocuments') }} ({{ allDocs.length }})
          </span>
        </div>

        <h2 v-if="!hasSearch" class="text-h6 font-weight-bold mb-3">
          {{ selectedFolder === ALL_KEY ? t('prescriptions.allDocuments') : selectedFolder }}
        </h2>

        <v-row>
          <v-col
            v-for="doc in (hasSearch ? allDocs : displayedDocs)"
            :key="doc.id"
            cols="12"
          >
            <MoleculesPrescriptionsDocumentCard
              :doc="doc"
              :formatted-date="formatDate(doc.uploadedAt)"
              :show-folder-tag="hasSearch || selectedFolder === ALL_KEY"
              @view="(url) => $emit('view', url)"
              @delete="(d) => $emit('deleteDoc', d)"
              @rename="(d, newN, done) => $emit('renameDoc', d, newN, done)"
              @share="(d) => $emit('shareDoc', d)"
            />
          </v-col>
        </v-row>
      </template>
    </div>

    <!-- Rename Folder Dialog -->
    <v-dialog v-model="renameDialog" max-width="400">
      <v-card rounded="xl" class="pa-4">
        <v-card-title class="text-h6 font-weight-bold">{{ t('prescriptions.renameFolder') }}</v-card-title>
        <v-card-text class="pt-2">
          <v-text-field
            v-model="editedFolderName"
            variant="outlined"
            density="comfortable"
            hide-details
            autofocus
            @keydown.enter="saveRenameFolder"
          />
        </v-card-text>
        <v-card-actions class="justify-end ga-2 pt-2">
          <v-btn variant="text" @click="renameDialog = false">{{ t('cancel') }}</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :loading="renamingFolder"
            @click="saveRenameFolder"
          >
            {{ t('save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'

const ALL_KEY = '__all__'

const props = defineProps<{
  visibleFolders: string[]
  allDocs: any[]
  getDocs: (f: string) => any[]
  formatDate: (t: any) => string
  hasSearch?: boolean
}>()

const emit = defineEmits(['renameFolder', 'deleteFolder', 'renameDoc', 'deleteDoc', 'view', 'shareDoc'])

const { t } = useI18n()
const { smAndDown } = useDisplay()
const { $device } = useNuxtApp()
const isMobileViewport = computed(() => smAndDown.value || $device.isMobile)

const selectedFolder = ref<string>(ALL_KEY)
const mobileView = ref<'folders' | 'docs'>('folders')

watch(() => props.visibleFolders, (folders) => {
  if (selectedFolder.value !== ALL_KEY && !folders.includes(selectedFolder.value)) {
    selectedFolder.value = ALL_KEY
  }
})

const displayedDocs = computed(() => {
  if (selectedFolder.value === ALL_KEY) return props.allDocs
  return props.getDocs(selectedFolder.value)
})

const openMobileFolder = (folder: string) => {
  selectedFolder.value = folder
  mobileView.value = 'docs'
}

const renameDialog = ref(false)
const targetFolder = ref('')
const editedFolderName = ref('')
const renamingFolder = ref(false)

const openRenameFolderDialog = (folder: string) => {
  targetFolder.value = folder
  editedFolderName.value = folder
  renameDialog.value = true
}

const saveRenameFolder = () => {
  const nextName = editedFolderName.value.trim()
  if (!nextName || nextName === targetFolder.value) {
    renameDialog.value = false
    return
  }
  renamingFolder.value = true
  emit('renameFolder', targetFolder.value, nextName, () => {
    if (selectedFolder.value === targetFolder.value) {
      selectedFolder.value = nextName
    }
    renamingFolder.value = false
    renameDialog.value = false
  })
}
</script>

<style scoped>
.master-detail-grid {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

.folder-sidebar {
  position: sticky;
  top: 84px;
}

.folder-sidebar-card {
  background-color: rgba(54, 67, 186, 0.05) !important;
  border: 1px solid rgba(54, 67, 186, 0.12) !important;
}

:global(.dark-mode) .folder-sidebar-card {
  background-color: rgba(107, 122, 255, 0.07) !important;
  border: 1px solid rgba(107, 122, 255, 0.18) !important;
}

.mobile-back-btn {
  letter-spacing: 0 !important;
}
</style>
