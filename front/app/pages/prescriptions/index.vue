<template>
  <v-sheet color="transparent" class="pa-4 pa-sm-6 pb-24 min-h-full">
    <div class="mx-auto" style="max-width: 1200px;">
      <div class="d-flex flex-column flex-md-row align-md-center justify-space-between ga-4 mb-6">
        <div class="min-w-0">
          <h1 class="text-h5 text-sm-h4 font-weight-bold text-primary mb-1">{{ t('nav.prescriptions') }}</h1>
          <p class="text-body-2 text-sm-body-1 text-medium-emphasis mb-0">{{ t('prescriptions.subtitle') }}</p>
        </div>
        <div class="d-flex align-center ga-2 ga-sm-3 prescriptions-controls">
          <div class="prescriptions-search-wrap">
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
          </div>

          <v-btn
            v-if="!isMobileViewport"
            color="primary"
            variant="flat"
            rounded="pill"
            height="44"
            prepend-icon="mdi-plus"
            class="text-none font-weight-semibold px-5 flex-shrink-0 create-prescription-btn"
            data-cy="scan-document-button"
            @click="openScanDocumentDialog"
          >
            {{ t('actions.scanDocument') }}
          </v-btn>
          <v-btn
            v-else
            icon="mdi-plus"
            color="primary"
            variant="flat"
            class="flex-shrink-0"
            data-cy="scan-document-button"
            :aria-label="t('actions.scanDocument')"
            @click="openScanDocumentDialog"
          />
        </div>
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

      <OrganismsPrescriptionsPrescriptionMasterDetail
        v-else
        :visible-folders="visibleFolders"
        :all-docs="filteredDocuments"
        :get-docs="getDocsByFolder"
        :format-date="formatDate"
        :has-search="Boolean(searchQuery.trim())"
        @view="viewDocument"
        @rename-folder="handleRenameFolder"
        @delete-folder="openDeleteFolderDialog"
        @rename-doc="handleRenameDoc"
        @delete-doc="confirmDelete"
        @share-doc="handleShare"
      />
    </div>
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
import DocumentScannerDialog, { type UploadDocumentsData } from '~/components/molecules/DocumentScannerDialog.vue';

const { t, locale } = useI18n()
const { smAndDown } = useDisplay()
const { $open, $device } = useNuxtApp()
const isMobileViewport = computed(() => smAndDown.value || $device.isMobile)
const docStore = useDocumentsStore()
const pdfService = usePdfService()
const dateLocales: Record<string, any> = { fr, en: enUS }

const searchQuery = ref('')

const filteredDocuments = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return docStore.allDocuments
  return docStore.allDocuments.filter(d => d.name.toLowerCase().includes(q) || d.folderName.toLowerCase().includes(q))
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

const openScanDocumentDialog = async () => {
  const toastType = await $open<'success' | 'canceled' | 'error'>(DocumentScannerDialog, {
    scrim: true,
    isPersistent: true,
    userFolders: docStore.existingFolders,
    uploadAction: async ({ folder, name, files }: UploadDocumentsData) => {
      const isPdfMode = files.every(f => f.type === 'application/pdf')

      if (isPdfMode) {
        for (let i = 0; i < files.length; i++) {
          const file = files[i]
          if (!file) continue
          const finalName = name && name.trim() !== ''
            ? (files.length > 1 ? `${name}_${i + 1}` : name)
            : file.name.replace(/\.[^/.]+$/, '')

          await docStore.uploadDocument(folder, finalName, file)
        }
      } else {
        const finalBlob = await pdfService.generatePdf(files)
        await docStore.uploadDocument(folder, name, finalBlob)
      }
    }
  })

  if (toastType && toastType !== 'canceled') {
    openToast(toastType, t(`scanDocumentDialog.toast.${toastType}`))
  }
}
</script>

<style scoped>
.create-prescription-btn {
  letter-spacing: 0 !important;
}

.prescriptions-controls {
  width: 100%;
}

.prescriptions-search-wrap {
  flex: 1 1 auto;
  min-width: 0;
}

@media (min-width: 960px) {
  .prescriptions-controls {
    width: auto;
  }

  .prescriptions-search-wrap {
    width: 300px;
    flex: 0 0 300px;
  }
}
</style>