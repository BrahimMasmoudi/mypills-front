<template>
  <v-app>
    <v-app-bar elevation="0" border="b" color="surface">
      <div class="d-flex align-center w-100 px-4">
        <v-btn
          v-if="!isMobileViewport"
          icon
          variant="text"
          class="mr-2"
          :aria-label="drawer ? 'Close navigation menu' : 'Open navigation menu'"
          :aria-expanded="drawer"
          @click.stop="drawer = !drawer"
        >
          <v-icon :icon="drawer ? 'mdi-close' : 'mdi-menu'"/>
        </v-btn>

        <NuxtLink to="/medications" class="d-flex align-center text-decoration-none cursor-pointer">
          <nuxt-icon name="application-icon" filled class="app-title-icon mr-2"/>
          <span class="app-title-text text-primary">{{ t('title') }}</span>
        </NuxtLink>

        <v-spacer/>

        <div v-if="userStore.user" class="d-flex align-center">
          <MoleculesUserMenu/>
        </div>
      </div>
    </v-app-bar>

    <LayoutNavigationDrawer v-if="!isMobileViewport" v-model="drawer"/>

    <LayoutBottomDrawer v-if="isMobileViewport"/>

    <v-speed-dial
      v-model="isDialOpen"
      location="bottom end"
      transition="slide-y-reverse-transition"
      class="main-speed-dial"
    >
      <template #activator="{ props: activatorProps }">
        <v-fab
          v-bind="activatorProps"
          color="primary"
          size="large"
          app
          data-cy="fab-button"
          :aria-label="t('add-pill')"
          :icon="isDialOpen ? 'mdi-close' : 'mdi-plus'"
          location="bottom end"
          :extended="!isMobileViewport"
          :text="!isMobileViewport ? t('add-pill') : ''"
          class="mr-4 mb-4 main-fab"
        />
      </template>

      <v-btn
        key="1"
        data-cy="add-medication-button"
        color="secondary"
        prepend-icon="mdi-pill"
        class="text-capitalize font-weight-bold"
        rounded="lg"
        size="large"
        @click="openAddMedicationDialog"
      >
        {{ t('actions.addMedication') }}
      </v-btn>
      <v-btn
        key="2"
        data-cy="create-reminder-button"
        color="primary"
        prepend-icon="mdi-alarm-plus"
        class="text-capitalize font-weight-bold d-flex align-center justify-start"
        rounded="lg"
        size="large"
        @click="openReminderDialog"
      >
        {{ t('actions.createReminder') }}
      </v-btn>
      <v-btn
        key="3"
        data-cy="scan-document-button"
        color="error"
        prepend-icon="mdi-folder-upload-outline"
        class="text-capitalize font-weight-bold"
        rounded="lg"
        size="large"
        @click="openScanDocumentDialog"
      >
        {{ t('actions.scanDocument') }}
      </v-btn>
    </v-speed-dial>

    <v-main class="app-main-canvas">
      <v-container fluid class="pa-0 h-100">
        <slot/>
      </v-container>
    </v-main>

    <template v-if="userStore.user">
      <template v-if="!isMobileViewport">
        <v-fab
          color="secondary"
          :icon="isAssistantOpen ? 'mdi-close' : 'mdi-chat-processing-outline'"
          size="large"
          elevation="3"
          class="assistant-fab assistant-fab-desktop"
          data-cy="assistant-fab"
          :aria-label="t('assistant.title')"
          @click="isAssistantOpen = !isAssistantOpen"
        />

        <div v-if="isAssistantOpen" class="assistant-popover">
          <AssistantChat @close="isAssistantOpen = false" />
        </div>
      </template>

      <template v-else>
        <v-fab
          color="secondary"
          icon="mdi-chat-processing-outline"
          size="large"
          elevation="3"
          class="assistant-fab assistant-fab-mobile"
          data-cy="assistant-fab-mobile"
          :aria-label="t('assistant.title')"
          @click="isAssistantOpen = true"
        />

        <v-dialog v-model="isAssistantOpen" fullscreen>
          <AssistantChat @close="isAssistantOpen = false" />
        </v-dialog>
      </template>
    </template>
  </v-app>
</template>

<script lang="ts" setup>
import { useI18n } from 'vue-i18n';
import { useUserStore } from '~/store/userStore';
import MoleculesUserMenu from '~/components/molecules/UserMenu.vue';
import ReminderCreationDialog from '~/components/molecules/reminder/ReminderCreationDialog.vue'
import { openToast, type ToastType } from '~/composables/openToast'
import { getCurrentUser } from 'vuefire'
import { storeToRefs } from 'pinia'
import { useCountryStore } from '~/store/country'
import type { Medication } from '~/types/medication';
import { useMedicationsStore } from '~/store/medications';
import type { CreateReminderRequest } from '~/types/reminder';
import { useReminderStore } from '~/store/reminder';
import CountryDialog from '~/components/molecules/CountryDialog.vue';
import { useLanguageStore } from '~/store/language';
import DocumentScannerDialog, { type UploadDocumentsData } from '~/components/molecules/DocumentScannerDialog.vue';
import { useDocumentsStore } from '~/store/documents';
import NotificationGuideDialog from '~/components/molecules/NotificationGuideDialog.vue';
import CreateMedicationDialog from '~/components/molecules/medications/CreateMedicationDialog.vue';
import AssistantChat from '~/components/molecules/assistant/AssistantChat.vue';
import { useDisplay } from 'vuetify';

const isAssistantOpen = ref(false)
const { smAndDown } = useDisplay()

const { t } = useI18n()
const { $open, $device } = useNuxtApp()
const isMobileViewport = computed(() => smAndDown.value || $device.isMobile)
const { selectedCountry } = storeToRefs(useCountryStore())
const medicationStore = useMedicationsStore()
const reminderStore = useReminderStore()
const countryStore = useCountryStore()
const notifications = useNotifications()
const langStore = useLanguageStore()
langStore.initLocale()
const docStore = useDocumentsStore()
const pdfService = usePdfService()
const guideSeen = useCookie('notification_guide_seen', { maxAge: 60 * 60 * 24 * 365 })


const checkCountryStatus = async () => {
  if (countryStore.selectedCountry === null) {
    const result = await $open<string | null>(CountryDialog, {
      scrim: true,
      isPersistent: true
    })

    if (result === 'FR') {
      countryStore.confirmFrance()
    } else {
      countryStore.clearCountry()
    }
  }
}

onMounted(async () => {
  medicationStore.initMedications()
  await checkCountryStatus()
  await notifications.registerNotificationToken()
  notifications.listenForMessages()

  if (!guideSeen.value && $device.isMobile) {
    // Open using your pattern
    const dontShow = await $open<boolean>(NotificationGuideDialog, {
      scrim: true,
      isPersistent: true
    })

    // If they checked the box, save the cookie for 1 year
    if (dontShow) {
      guideSeen.value = 'true'
    }
  }
})

const userStore = useUserStore()
const isDialOpen = ref(false)

const drawer = ref(false)
const { medications } = storeToRefs(medicationStore)

const validMedications = computed(() =>
    medications.value?.filter(m => m.status === 'valid') ?? []
)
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
    medications: medications.value,
    selectedCountry: selectedCountry.value ?? 'OTHER',
  })
  if (toastType && toastType !== 'canceled') openToast(toastType, t(toastType))
}

const openReminderDialog = async () => {
  const toastType = await $open<ToastType>(ReminderCreationDialog, {
    scrim: true,
    isPersistent: true,
    createReminder: async (req: CreateReminderRequest) => {
      await reminderStore.createSchedule(req)
    },
    validMedications: validMedications.value,
    reminders: reminderStore.reminders
  })
  if (toastType && toastType !== 'canceled') openToast(toastType, t(`reminderDialog.toast.${toastType}`))
}

const openScanDocumentDialog = async () => {
  const toastType = await $open<'success' | 'canceled' | 'error'>(DocumentScannerDialog, {
    scrim: true,
    isPersistent: true,
    userFolders: docStore.existingFolders,

    uploadAction: async ({ folder, name, files }: UploadDocumentsData) => {
      const isPdfMode = files.every((f) => f.type === 'application/pdf')

      if (isPdfMode) {
        for (let i = 0; i < files.length; i++) {
          const file = files[i]
          if (!file) continue
          let finalName: string

          if (name && name.trim() !== '') {
            finalName = files.length > 1 ? `${name}_${i + 1}` : name
          } else {
            finalName = file.name.replace(/\.[^/.]+$/, '')
          }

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
.app-title-text {
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: -0.5px;
}

.app-title-icon :deep(svg) {
  width: 28px !important;
  height: 28px !important;
}

.cursor-pointer {
  cursor: pointer;
}

.app-main-canvas {
  background-color: var(--bg-surface);
}

.main-speed-dial,
.main-fab {
  z-index: 1006 !important;
}

.assistant-fab {
  position: fixed;
  z-index: 1005;
}

.assistant-fab-desktop {
  bottom: 92px;
  right: 16px;
}

.assistant-fab-mobile {
  bottom: 140px;
  right: 16px;
}

.assistant-popover {
  position: fixed;
  bottom: 96px;
  right: 92px;
  z-index: 1010;
  width: 420px;
  max-width: calc(100vw - 112px);
  height: min(560px, calc(100dvh - 176px));
}
</style>