<template>
  <v-sheet color="transparent" class="pa-4 pa-sm-6 pb-24 min-h-full">
    <div class="d-flex flex-column flex-sm-row align-sm-center justify-space-between ga-4 mb-6">
      <div class="min-w-0">
        <h1 class="text-h5 text-sm-h4 font-weight-bold text-primary mb-1">{{ t('nav.prescriptions') }}</h1>
        <p class="text-body-2 text-sm-body-1 text-medium-emphasis mb-0">{{ t('prescriptions.subtitle') }}</p>
      </div>
      <v-responsive :max-width="!isMobileViewport ? '320px' : '100%'" class="w-100">
        <v-text-field
          v-model="searchQuery"
          :placeholder="t('prescriptions.search')"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
          bg-color="surface"
          density="comfortable"
          rounded="lg"
          hide-details
          clearable
          color="primary"
        />
      </v-responsive>
    </div>

    <v-row
      v-if="docStore.isLoading"
      justify="center"
      align="center"
      class="py-16"
    >
      <v-progress-circular indeterminate color="primary" size="48"/>
    </v-row>

    <v-sheet
      v-else-if="filteredDocuments.length === 0"
      color="transparent"
      class="d-flex flex-column align-center justify-center py-16 text-center"
    >
      <v-avatar
        color="primary"
        variant="tonal"
        size="72"
        rounded="xl"
        class="mb-4"
      >
        <v-icon
          :icon="searchQuery ? 'mdi-file-search-outline' : 'mdi-file-document-outline'"
          size="36"
        />
      </v-avatar>
      <p class="text-h6 font-weight-semibold text-medium-emphasis">{{
        searchQuery ? t('prescriptions.noResults') : t('prescriptions.empty')
      }}</p>
    </v-sheet>

    <OrganismsPrescriptionsPrescriptionExpansionList
      v-else
      v-model:opened-panels="openedPanels"
      :visible-folders="visibleFolders"
      :get-docs="getDocsByFolder"
      :format-date="formatDate"
      @view="viewDocument"
      @rename-folder="handleRenameFolder"
      @delete-folder="openDeleteFolderDialog"
      @rename-doc="handleRenameDoc"
      @delete-doc="confirmDelete"
      @share-doc="handleShare"
    />
  </v-sheet>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { format } from 'date-fns'
import { fr, enUS } from 'date-fns/locale'
import { useDocumentsStore } from '~/store/documents';
import type { ToastType } from '~/composables/openToast';
import ValidationWithWarningDialog from '~/components/molecules/ValidationWithWarningDialog.vue';
import MoleculesShareDialog from '~/components/molecules/ShareDialog.vue';

const { t, locale } = useI18n()
const { smAndDown } = useDisplay()
const { $open, $device } = useNuxtApp()
const isMobileViewport = computed(() => smAndDown.value || $device.isMobile)
const docStore = useDocumentsStore()
const dateLocales: Record<string, any> = { fr, en: enUS }

const searchQuery = ref('')
const openedPanels = ref<string[]>([])

watch(searchQuery, (val) => {
  openedPanels.value = val ? [...visibleFolders.value] : []
})

const filteredDocuments = computed(() => {
  const q = searchQuery.value.toLowerCase()
  return docStore.allDocuments.filter(d => d.name.toLowerCase().startsWith(q) || d.folderName.toLowerCase().startsWith(q))
})

const visibleFolders = computed(() => {
  const folders = new Set<string>()
  filteredDocuments.value.forEach(d => folders.add(d.folderName))
  return Array.from(folders).sort()
})

const getDocsByFolder = (folderName: string) => filteredDocuments.value.filter(d => d.folderName === folderName)

const formatDate = (timestamp: any) => {
  if (!timestamp) return ''
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp)
  return format(date, 'dd MMM yyyy', { locale: dateLocales[locale.value] || enUS })
}

const viewDocument = (url: string) => window.open(url, '_blank')

const openDeleteFolderDialog = async (folder: string) => {
  const result = await $open<ToastType>(ValidationWithWarningDialog, {
    scrim: true, title: t('dialogDelete.title'), message: t('dialogDelete.message')
  })
  if (result === 'success') await docStore.deleteFolder(folder)
}

const confirmDelete = async (doc: any) => {
  const result = await $open<ToastType>(ValidationWithWarningDialog, {
    scrim: true, title: t('dialogDelete.title'), message: t('dialogDelete.message')
  })
  if (result === 'success') await docStore.deleteDocument(doc)
}

const handleRenameDoc = async (doc: any, newName: string, done: () => void) => {
  try {
    await docStore.renameDocument(doc, newName)
  } catch (e) {
    console.error(e)
  } finally {
    done()
  }
}

const handleRenameFolder = async (oldName: string, newName: string, done: () => void) => {
  try {
    await docStore.renameFolder(oldName, newName)
  } catch (e) {
    console.error(e)
  } finally {
    done()
  }
}

const handleShare = async (doc: any) => {
  try {
    await $open(MoleculesShareDialog, {
      doc
    })
  } catch (e) {
    console.error('Error opening share dialog:', e)
  }
}
</script>