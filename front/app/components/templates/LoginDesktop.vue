<template>
  <div class="login-desktop-shell d-flex min-h-screen w-100 overflow-hidden position-relative">
    <v-row no-gutters class="flex-grow-1">
      <!-- LEFT SIDE: Brand & Value Proposition -->
      <v-col
        cols="12"
        md="6"
        lg="7"
        class="d-none d-md-flex align-center justify-center pa-10 pa-lg-14 brand-panel position-relative overflow-hidden"
      >
        <div class="brand-panel-glow" aria-hidden="true" />
        <div class="d-flex flex-column max-width-560 w-100 position-relative z-10">
          <!-- App Logo & Name -->
          <div class="d-flex align-center ga-4 mb-4">
            <div class="logo-box bg-white elevation-2">
              <nuxt-icon filled name="application-icon" class="logo-icon" />
            </div>
            <h1 class="text-h3 font-weight-black tracking-tight text-white">
              MyPills
            </h1>
          </div>

          <h2 class="text-h5 font-weight-medium mb-10 text-white brand-catchphrase">
            {{ t('landing.catchphrase') }}
          </h2>

          <!-- Feature Highlights List -->
          <div class="d-flex flex-column ga-3">
            <div
              v-for="feature in features"
              :key="feature.title"
              class="feature-item d-flex align-center ga-4 pa-4 rounded-xl"
            >
              <div class="icon-circle bg-white text-primary">
                <v-icon :icon="feature.icon" size="22" />
              </div>
              <div class="min-w-0">
                <h3 class="text-subtitle-1 font-weight-bold text-white">
                  {{ feature.title }}
                </h3>
                <p class="text-body-2 text-white-muted mb-0">
                  {{ feature.desc }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </v-col>

      <!-- RIGHT SIDE: Login Card -->
      <v-col
        cols="12"
        md="6"
        lg="5"
        class="d-flex align-center justify-center pa-6 pa-sm-10 login-canvas"
      >
        <v-card
          class="mypills-card w-100 max-width-420 rounded-xl pa-8 position-relative"
          elevation="0"
        >
          <!-- Theme & Language Controls -->
          <div class="position-absolute top-0 right-0 pa-3 d-flex ga-1">
            <MoleculesThemeSwitcher variant="text" />
            <MoleculesLanguageMenu variant="text" />
          </div>

          <!-- Login Content -->
          <div class="text-center mt-8">
            <div class="mb-6">
              <h2 class="text-h4 font-weight-bold mb-2 text-high-emphasis">
                {{ t('login.welcome') }}
              </h2>
              <p class="text-body-2 text-medium-emphasis mb-0">
                {{ t('login.subtitle') }}
              </p>
            </div>

            <v-btn
              height="52"
              block
              color="primary"
              class="google-btn mb-5 font-weight-bold text-body-1 rounded-lg text-none"
              :loading="isLoading"
              variant="outlined"
              elevation="0"
              data-cy="google-login-button"
              @click.prevent="emit('login')"
            >
              <template #prepend>
                <div class="mr-2 d-flex">
                  <nuxt-icon filled name="google" class="google-icon" />
                </div>
              </template>
              {{ t('login.google') }}
            </v-btn>

            <div class="d-flex justify-center flex-wrap ga-2 mb-4">
              <v-chip
                size="small"
                variant="tonal"
                color="success"
                rounded="pill"
                class="font-weight-medium"
              >
                <v-icon start icon="mdi-lock-outline" size="14" />
                {{ t('login.badges.encrypted') }}
              </v-chip>
              <v-chip
                size="small"
                variant="tonal"
                color="primary"
                rounded="pill"
                class="font-weight-medium"
              >
                <v-icon start icon="mdi-cloud-check-outline" size="14" />
                {{ t('login.badges.cloud') }}
              </v-chip>
            </div>

            <p class="text-caption text-medium-emphasis mb-0 px-2">
              {{ t('login.privacy') }}
            </p>
          </div>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<script lang="ts" setup>
import { useI18n } from 'vue-i18n'
import MoleculesLanguageMenu from '~/components/molecules/LanguageMenu.vue'
import MoleculesThemeSwitcher from '~/components/molecules/ThemeSwitcher.vue'

const { t } = useI18n()

defineProps<{
  isLoading: boolean
}>()

const emit = defineEmits(['login'])

const features = computed(() => [
  {
    title: t('landing.features.track.title'),
    desc: t('landing.features.track.desc'),
    icon: 'mdi-package-variant-closed',
  },
  {
    title: t('landing.features.reminders.title'),
    desc: t('landing.features.reminders.desc'),
    icon: 'mdi-bell-ring-outline',
  },
  {
    title: t('landing.features.scan.title'),
    desc: t('landing.features.scan.desc'),
    icon: 'mdi-barcode-scan',
  },
  {
    title: t('landing.features.prescriptions.title'),
    desc: t('landing.features.prescriptions.desc'),
    icon: 'mdi-shield-lock-outline',
  },
])
</script>

<style scoped>
.min-h-screen {
  min-height: 100dvh;
}

.z-10 {
  z-index: 10;
}

.max-width-560 {
  max-width: 560px;
}

.max-width-420 {
  max-width: 420px;
}

.tracking-tight {
  letter-spacing: -0.03em;
}

.login-canvas {
  background-color: var(--bg-surface);
}

.brand-panel {
  background: linear-gradient(155deg, #27348b 0%, #3643ba 55%, #4338ca 100%);
}

.brand-panel-glow {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 18% 20%, rgba(255, 255, 255, 0.12) 0%, transparent 48%),
    radial-gradient(circle at 82% 82%, rgba(13, 148, 136, 0.22) 0%, transparent 52%);
  pointer-events: none;
}

.brand-catchphrase {
  opacity: 0.92;
  line-height: 1.35;
}

.text-white-muted {
  color: rgba(255, 255, 255, 0.82);
}

.logo-box {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.logo-icon :deep(svg) {
  width: 34px;
  height: 34px;
}

.feature-item {
  background-color: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.16);
  backdrop-filter: blur(8px);
}

.icon-circle {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.google-icon :deep(svg) {
  width: 22px;
  height: 22px;
}
</style>
