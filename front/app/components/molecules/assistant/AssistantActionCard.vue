<template>
  <v-card
    variant="outlined"
    class="mt-2 pa-3 action-preview-card"
    :class="`action-status-${effectiveStatus}`"
    rounded="lg"
    data-cy="assistant-action-card"
  >
    <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-2">
      <v-chip
        size="small"
        :color="cardColor"
        variant="tonal"
        class="font-weight-bold action-chip"
      >
        {{ t(`assistant.actions.${preview.actionType}`, preview.actionType) }}
      </v-chip>
      <v-chip
        size="x-small"
        :color="cardColor"
        variant="outlined"
        class="action-chip"
        data-cy="assistant-action-status"
      >
        {{ t(`assistant.status.${effectiveStatus}`) }}
      </v-chip>
    </div>

    <p class="text-body-2 font-weight-medium action-summary mb-0">
      {{ preview.summary }}
    </p>

    <div v-if="effectiveStatus === 'pending'" class="d-flex ga-2 mt-3">
      <v-btn
        size="small"
        color="primary"
        variant="flat"
        rounded="lg"
        data-cy="assistant-confirm-button"
        :loading="loading"
        :disabled="loading"
        @click="$emit('confirm')"
      >
        {{ t('confirm') }}
      </v-btn>
      <v-btn
        size="small"
        variant="outlined"
        color="secondary"
        rounded="lg"
        data-cy="assistant-cancel-button"
        :disabled="loading"
        @click="$emit('cancel')"
      >
        {{ t('cancel') }}
      </v-btn>
    </div>
  </v-card>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ActionPreviewStatus, AssistantActionPreview } from '~/types/assistant'

const props = defineProps<{
    preview: AssistantActionPreview
    loading?: boolean
}>()

defineEmits<{
    confirm: []
    cancel: []
}>()

const { t } = useI18n()
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
    timer = setInterval(() => {
        now.value = Date.now()
    }, 5000)
})

onUnmounted(() => {
    if (timer) clearInterval(timer)
})

const effectiveStatus = computed<ActionPreviewStatus>(() => {
    if (props.preview.status === 'pending' && props.preview.expiresAt <= now.value) {
        return 'expired'
    }
    return props.preview.status
})

const cardColor = computed(() => {
    switch (effectiveStatus.value) {
        case 'consumed':
            return 'success'
        case 'cancelled':
        case 'expired':
            return 'secondary'
        case 'failed':
            return 'error'
        default:
            return 'primary'
    }
})
</script>

<style scoped>
.action-preview-card {
  background-color: rgba(var(--v-theme-primary), 0.06);
  border-color: rgba(var(--v-theme-on-surface), 0.14);
}

.action-status-consumed {
  background-color: rgba(var(--v-theme-success), 0.08);
  border-color: rgba(var(--v-theme-success), 0.35);
}

.action-status-failed {
  background-color: rgba(var(--v-theme-error), 0.08);
  border-color: rgba(var(--v-theme-error), 0.35);
}

.action-summary {
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.45;
}

.action-chip {
  max-width: 100%;
}
</style>
