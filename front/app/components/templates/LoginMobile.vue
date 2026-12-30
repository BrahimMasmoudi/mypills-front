<template>
  <div class="mobile-login-container d-flex flex-column min-h-screen w-100 position-relative">
    <!-- 1. HERO SECTION -->
    <div class="hero-section position-relative d-flex flex-column align-center justify-center text-center px-6 pt-10 pb-8 flex-grow-1">
      <div class="hero-glow" aria-hidden="true" />
      <div class="position-relative z-10 w-100 max-width-340">
        <div class="logo-box mx-auto mb-4 bg-white elevation-3">
          <nuxt-icon filled name="application-icon" class="logo-svg" />
        </div>
        <h1 class="text-h4 font-weight-black tracking-tight mb-2 text-white">
          MyPills
        </h1>
        <p class="text-body-2 font-weight-medium text-white-muted mb-6">
          {{ t('landing.catchphrase') }}
        </p>

        <!-- Compact 2x2 Feature Grid -->
        <div class="feature-grid">
          <div
            v-for="feature in features"
            :key="feature.title"
            class="feature-pill d-flex align-center ga-2 pa-2 px-3 rounded-lg text-left"
          >
            <v-icon
              :icon="feature.icon"
              size="18"
              color="white"
              class="flex-shrink-0"
            />
            <span class="text-caption font-weight-semibold text-white feature-pill-text">
              {{ feature.title }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. BOTTOM LOGIN SHEET -->
    <v-sheet color="surface" class="bottom-sheet rounded-t-xl pa-6 pb-8 position-relative z-20">
      <!-- Theme & Language Controls -->
      <div class="position-absolute top-0 right-0 pa-3 d-flex ga-1">
        <MoleculesThemeSwitcher variant="text" size="small" />
        <MoleculesLanguageMenu variant="text" size="small" />
      </div>

      <div class="text-center mb-6 pt-6">
        <h2 class="text-h5 font-weight-bold mb-1 text-high-emphasis">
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

      <p class="text-caption text-center text-medium-emphasis mb-0">
        {{ t('login.privacy') }}
      </p>
    </v-sheet>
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
    icon: 'mdi-package-variant-closed',
  },
  {
    title: t('landing.features.reminders.title'),
    icon: 'mdi-bell-ring-outline',
  },
  {
    title: t('landing.features.scan.title'),
    icon: 'mdi-barcode-scan',
  },
  {
    title: t('landing.features.prescriptions.title'),
    icon: 'mdi-shield-lock-outline',
  },
])
</script>

<style scoped>
.min-h-screen {
  min-height: 100dvh;
}

.mobile-login-container {
  background: linear-gradient(165deg, #27348b 0%, #3643ba 60%, #4338ca 100%);
}

.hero-glow {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 50% 25%, rgba(255, 255, 255, 0.14) 0%, transparent 60%);
  pointer-events: none;
}

.z-10 {
  z-index: 10;
}

.z-20 {
  z-index: 20;
}

.max-width-340 {
  max-width: 340px;
}

.tracking-tight {
  letter-spacing: -0.03em;
}

.text-white-muted {
  color: rgba(255, 255, 255, 0.85);
}

.logo-box {
  width: 64px;
  height: 64px;
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.logo-svg :deep(svg) {
  width: 36px;
  height: 36px;
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.feature-pill {
  background-color: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.18);
  backdrop-filter: blur(8px);
}

.feature-pill-text {
  line-height: 1.25;
}

.bottom-sheet {
  box-shadow: 0 -8px 32px rgba(15, 23, 42, 0.16) !important;
}

.google-icon :deep(svg) {
  width: 20px;
  height: 20px;
}
</style>
