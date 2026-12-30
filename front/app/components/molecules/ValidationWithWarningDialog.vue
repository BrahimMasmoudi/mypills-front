<template>
  <!-- Desktop Layout -->
  <v-dialog
    v-if="!isMobileDialog"
    v-model="isActive"
    :persistent="isPersistent"
    :scrim="scrim"
    :width="width"
    max-width="480"
    data-cy="validation-with-warning-dialog"
    content-class="elevation-0"
    @keydown.esc="cancelAndClose"
  >
    <v-card class="mypills-card rounded-xl pa-6" elevation="8">
      <div class="d-flex flex-column align-center text-center">
        <!-- Icon -->
        <v-avatar
          color="error"
          variant="tonal"
          size="64"
          rounded="xl"
          class="mb-4"
        >
          <v-icon icon="mdi-alert-circle-outline" size="34" />
        </v-avatar>

        <!-- Title -->
        <v-card-title class="text-h6 font-weight-bold pt-0 pb-2 text-wrap">
          {{ title }}
        </v-card-title>

        <!-- Dynamic Content/Message -->
        <v-card-text class="text-body-2 text-medium-emphasis py-1 px-4">
          {{ message }}
        </v-card-text>

        <!-- Actions -->
        <v-card-actions class="w-100 justify-center pt-6 ga-3">
          <v-btn
            variant="outlined"
            size="large"
            rounded="lg"
            color="medium-emphasis"
            class="flex-grow-1 text-none font-weight-bold"
            height="46"
            autofocus
            @click="cancelAndClose"
          >
            {{ t('cancel') }}
          </v-btn>

          <v-btn
            color="error"
            variant="flat"
            size="large"
            rounded="lg"
            class="flex-grow-1 text-none font-weight-bold"
            height="46"
            data-cy="confirm-deletion-button"
            :loading="loading"
            @click="onConfirmClick"
          >
            {{ t('confirm') }}
          </v-btn>
        </v-card-actions>
      </div>
    </v-card>
  </v-dialog>

  <!-- Mobile Layout (Bottom Sheet Style) -->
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
    <v-card class="mypills-card rounded-t-xl pa-5 pb-8" elevation="8">
      <div class="d-flex flex-column align-center text-center">
        <!-- Drag Handle Indicator -->
        <v-sheet
          color="surface-variant"
          height="4"
          width="40"
          class="rounded-pill mb-5"
        />

        <v-avatar
          color="error"
          variant="tonal"
          size="60"
          rounded="xl"
          class="mb-4"
        >
          <v-icon icon="mdi-alert-circle-outline" size="32" />
        </v-avatar>

        <h3 class="text-h6 font-weight-bold mb-2">
          {{ title }}
        </h3>

        <p class="text-body-2 text-medium-emphasis px-2 mb-6">
          {{ message }}
        </p>

        <div class="d-flex flex-column w-100 ga-2">
          <v-btn
            block
            color="error"
            variant="flat"
            size="large"
            height="48"
            data-cy="confirm-deletion-button"
            class="text-none font-weight-bold rounded-lg"
            :loading="loading"
            @click="onConfirmClick"
          >
            {{ t('confirm') }}
          </v-btn>

          <v-btn
            block
            variant="text"
            size="large"
            height="44"
            color="medium-emphasis"
            class="text-none font-weight-bold rounded-lg"
            @click="cancelAndClose"
          >
            {{ t('cancel') }}
          </v-btn>
        </div>
      </div>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
import { useI18n } from 'vue-i18n';
import { useDisplay } from 'vuetify';
import type { ToastType } from '~/composables/openToast';

const { t } = useI18n()
const { smAndDown } = useDisplay()
const { $device } = useNuxtApp()
const isMobileDialog = computed(() => smAndDown.value || $device.isMobile)
const isActive = ref(true)
const loading = ref(false)
const { close, width = 480 } = defineProps<{
  close: (toastType: ToastType) => void
  isPersistent: boolean
  scrim: boolean
  title: string
  message: string
  width?: number
}>()

const onConfirmClick = () => close('success')

const cancelAndClose = () => close('canceled')
</script>

<style scoped>
</style>