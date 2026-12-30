<template>
  <v-card class="assistant-modal-card d-flex flex-column" rounded="xl" elevation="12">
    <div class="assistant-header d-flex align-center justify-space-between px-4 py-3">
      <div class="d-flex align-center ga-3">
        <div class="assistant-avatar d-flex align-center justify-center">
          <v-icon icon="mdi-chat-processing-outline" size="20" color="white" />
        </div>
        <div>
          <div class="assistant-title text-subtitle-1 font-weight-bold">
            {{ t('assistant.title') }}
          </div>
          <div class="assistant-subtitle text-caption">
            {{ t('assistant.subtitle') }}
          </div>
        </div>
      </div>

      <div class="d-flex align-center ga-1">
        <v-btn
          v-if="assistantStore.allMessages.length > 0"
          icon
          size="small"
          variant="text"
          color="secondary"
          data-cy="assistant-clear-button"
          :title="t('assistant.clearChat')"
          :loading="assistantStore.isClearing"
          @click="assistantStore.clearThread()"
        >
          <v-icon icon="mdi-delete-sweep-outline" />
        </v-btn>
        <v-btn
          icon
          size="small"
          variant="text"
          color="secondary"
          data-cy="assistant-close-button"
          @click="$emit('close')"
        >
          <v-icon icon="mdi-close" />
        </v-btn>
      </div>
    </div>

    <v-divider />

    <v-alert
      v-if="assistantStore.errorCode"
      type="error"
      variant="tonal"
      class="ma-3 mb-0"
      density="compact"
      closable
      @click:close="assistantStore.errorCode = null"
    >
      <div class="d-flex align-center justify-space-between flex-wrap ga-2">
        <span class="text-body-2">{{ t(`assistant.errors.${assistantStore.errorCode}`) }}</span>
        <v-btn
          v-if="assistantStore.lastFailedMessage"
          size="x-small"
          variant="outlined"
          color="error"
          @click="assistantStore.retryLastMessage(currentLocale)"
        >
          {{ t('assistant.retry') }}
        </v-btn>
      </div>
    </v-alert>

    <div ref="messagesEndRef" class="flex-grow-1 overflow-y-auto pa-4 messages-scroll">
      <div
        v-if="assistantStore.allMessages.length === 0"
        class="empty-state text-center py-4 px-2"
      >
        <div class="empty-icon-wrap mx-auto mb-3 d-flex align-center justify-center">
          <v-icon icon="mdi-pill" size="28" color="primary" />
        </div>
        <p class="empty-title text-subtitle-1 font-weight-bold mb-1">
          {{ t('assistant.emptyTitle') }}
        </p>
        <p class="empty-subtitle text-body-2 mb-4">
          {{ t('assistant.emptySubtitle') }}
        </p>
        <div v-if="userStore.isSuperUser" class="d-flex flex-column ga-2 align-center mb-2">
          <v-btn
            v-for="(example, idx) in examplePrompts"
            :key="idx"
            variant="tonal"
            color="primary"
            size="small"
            rounded="pill"
            class="example-chip text-none"
            @click="useExample(example)"
          >
            {{ example }}
          </v-btn>
        </div>
      </div>

      <div v-else class="d-flex flex-column ga-3">
        <div
          v-for="msg in assistantStore.allMessages"
          :key="msg.id"
          class="d-flex"
          :class="msg.role === 'user' ? 'justify-end' : 'justify-start'"
        >
          <div
            class="pa-3 message-bubble"
            :class="msg.role === 'user' ? 'bubble-user' : 'bubble-assistant'"
          >
            <div class="text-body-2 white-space-pre-wrap" :class="{ 'font-weight-medium': Boolean(msg.reminders?.length) }">{{ msg.text }}</div>
            <div
              v-if="msg.reminders && msg.reminders.length > 0"
              class="reminder-schedule-list mt-2"
              data-cy="assistant-reminder-list"
            >
              <div
                v-for="rem in msg.reminders"
                :key="rem.reminderId"
                class="reminder-schedule-row py-2"
              >
                <div class="d-flex align-center justify-space-between ga-2">
                  <div class="d-flex align-center flex-wrap ga-1 min-w-0">
                    <span class="text-body-2 font-weight-medium text-truncate">
                      {{ rem.medName }}
                    </span>
                    <v-chip
                      size="x-small"
                      variant="tonal"
                      color="primary"
                      class="reminder-dose-chip"
                    >
                      {{ rem.quantity }} {{ rem.unit || 'pills' }}
                    </v-chip>
                  </div>
                  <v-chip
                    size="x-small"
                    variant="tonal"
                    :color="reminderStatusColor(rem.status)"
                    :prepend-icon="reminderStatusIcon(rem.status)"
                    class="flex-shrink-0"
                  >
                    {{ t(`assistant.reminders.statuses.${rem.status}`) }}
                  </v-chip>
                </div>
                <div
                  v-if="rem.scheduledTime"
                  class="d-flex align-center ga-1 mt-1 text-caption reminder-time-row"
                >
                  <v-icon icon="mdi-calendar-clock" size="13" />
                  <span>{{ rem.scheduledTime }}</span>
                </div>
              </div>
            </div>
            <div
              v-if="msg.choices && msg.choices.length > 0 && msg.id === latestAssistantMessageId"
              class="d-flex flex-wrap ga-2 mt-3"
            >
              <v-chip
                v-for="(choice, cIdx) in msg.choices"
                :key="cIdx"
                color="primary"
                variant="tonal"
                size="small"
                clickable
                :disabled="assistantStore.isSending"
                @click="selectChoice(choice.value)"
              >
                {{ choice.label }}
              </v-chip>
            </div>
            <AssistantActionCard
              v-if="msg.actionPreview"
              :preview="msg.actionPreview"
              :loading="assistantStore.confirmingMessageId === msg.id"
              @confirm="assistantStore.confirmAction(msg.id, 'confirm')"
              @cancel="assistantStore.confirmAction(msg.id, 'cancel')"
            />
          </div>
        </div>
      </div>

      <div v-if="assistantStore.isSending" class="d-flex justify-start mt-3">
        <div class="bubble-assistant thinking-bubble px-4 py-3 d-flex align-center ga-3">
          <span class="thinking-dots" aria-hidden="true">
            <span class="thinking-dot" />
            <span class="thinking-dot" />
            <span class="thinking-dot" />
          </span>
          <span class="thinking-label text-body-2">{{ t('assistant.thinking') }}</span>
        </div>
      </div>
    </div>

    <v-divider />

    <div class="assistant-templates-bar px-3 pt-3 pb-2">
      <AssistantTemplateBuilder
        :loading="assistantStore.isSending"
        @run-template="handleRunTemplate"
      />
    </div>

    <template v-if="userStore.isSuperUser">
      <v-divider />

      <div class="assistant-input-bar pa-3 d-flex align-end ga-2">
        <v-textarea
          v-model="draft"
          :placeholder="t('assistant.inputPlaceholder')"
          rows="1"
          max-rows="4"
          auto-grow
          variant="outlined"
          color="primary"
          rounded="xl"
          hide-details
          density="compact"
          class="assistant-textarea"
          :disabled="assistantStore.isSending"
          @keydown.enter.exact.prevent="handleSend"
        />
        <v-btn
          color="primary"
          icon
          size="40"
          elevation="0"
          :loading="assistantStore.isSending"
          :disabled="!draft.trim() || assistantStore.isSending"
          @click="handleSend"
        >
          <v-icon icon="mdi-send" />
        </v-btn>
      </div>
    </template>
  </v-card>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAssistantStore } from '~/store/assistant'
import { useUserStore } from '~/store/userStore'
import type { AssistantLocale, TemplateExecutionParams } from '~/types/assistant'
import AssistantActionCard from './AssistantActionCard.vue'
import AssistantTemplateBuilder from './AssistantTemplateBuilder.vue'

defineEmits<{
    close: []
}>()

const { t, tm, rt, locale } = useI18n()
const assistantStore = useAssistantStore()
const userStore = useUserStore()
const draft = ref('')
const messagesEndRef = ref<HTMLElement | null>(null)

const currentLocale = computed<AssistantLocale>(() => (locale.value === 'fr' ? 'fr' : 'en'))

const latestAssistantMessageId = computed<string | null>(() => {
    const list = assistantStore.allMessages
    if (!list || list.length === 0) return null
    for (let i = list.length - 1; i >= 0; i--) {
        if (list[i]?.role === 'assistant') {
            return list[i]!.id
        }
    }
    return null
})

const examplePrompts = computed<string[]>(() => {
    const items = tm('assistant.examples')
    if (!Array.isArray(items)) return []
    return items.map((item) => (typeof item === 'string' ? item : rt(item)))
})

async function handleSend() {
    const text = draft.value.trim()
    if (!text) return
    draft.value = ''
    const ok = await assistantStore.sendMessage(text, currentLocale.value)
    if (!ok) {
        draft.value = text
    }
}

async function handleRunTemplate(params: TemplateExecutionParams) {
    if (params.templateId === 'expiring' || params.templateId === 'reminders') {
        await assistantStore.executeReadTemplate(params, currentLocale.value)
    } else if (params.templateId === 'updateStock') {
        await assistantStore.executeWriteTemplate(params, currentLocale.value)
    } else if (params.templateId === 'deleteMedication') {
        await assistantStore.proposeLocalDelete(params, currentLocale.value)
    }
}

function useExample(example: string) {
    draft.value = example
}

async function selectChoice(value: string) {
    await assistantStore.sendMessage(value, currentLocale.value)
}

function reminderStatusColor(status: 'pending' | 'done' | 'failed'): string {
    if (status === 'done') return 'success'
    if (status === 'failed') return 'error'
    return 'warning'
}

function reminderStatusIcon(status: 'pending' | 'done' | 'failed'): string {
    if (status === 'done') return 'mdi-check-circle-outline'
    if (status === 'failed') return 'mdi-alert-circle-outline'
    return 'mdi-clock-outline'
}

watch(
    () => assistantStore.allMessages.length,
    async () => {
        await nextTick()
        if (messagesEndRef.value) {
            messagesEndRef.value.scrollTop = messagesEndRef.value.scrollHeight
        }
    }
)
</script>

<style scoped>
.assistant-modal-card {
  background-color: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  height: 100%;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.assistant-header {
  background-color: rgb(var(--v-theme-surface));
}

.assistant-avatar {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background-color: rgb(var(--v-theme-primary));
  flex-shrink: 0;
}

.assistant-title {
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.25;
}

.assistant-subtitle {
  color: rgba(var(--v-theme-on-surface), 0.68);
  line-height: 1.3;
}

.messages-scroll {
  background-color: rgb(var(--v-theme-background));
  min-height: 200px;
}

.empty-icon-wrap {
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background-color: rgba(var(--v-theme-primary), 0.12);
}

.empty-title {
  color: rgb(var(--v-theme-on-surface));
}

.empty-subtitle {
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.example-chip {
  max-width: 100%;
  height: auto !important;
  padding-top: 6px;
  padding-bottom: 6px;
  white-space: normal;
}

.message-bubble {
  max-width: 85%;
  border-radius: 16px;
  line-height: 1.45;
}

.bubble-user {
  background-color: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  border-bottom-right-radius: 4px;
}

.bubble-assistant {
  background-color: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-bottom-left-radius: 4px;
}

.thinking-bubble {
  border-radius: 16px;
  border-bottom-left-radius: 4px;
}

.thinking-dots {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.thinking-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background-color: rgb(var(--v-theme-primary));
  animation: assistant-pulse 1.2s ease-in-out infinite;
}

.thinking-dot:nth-child(2) {
  animation-delay: 0.2s;
}

.thinking-dot:nth-child(3) {
  animation-delay: 0.4s;
}

.thinking-label {
  color: rgba(var(--v-theme-on-surface), 0.72);
}

@keyframes assistant-pulse {
  0%, 80%, 100% {
    opacity: 0.25;
    transform: scale(0.85);
  }
  40% {
    opacity: 1;
    transform: scale(1.1);
  }
}

.assistant-templates-bar,
.assistant-input-bar {
  background-color: rgb(var(--v-theme-surface));
}

.assistant-textarea :deep(textarea) {
  color: rgb(var(--v-theme-on-surface)) !important;
}

.white-space-pre-wrap {
  white-space: pre-wrap;
}

.reminder-schedule-list {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}

.reminder-schedule-row + .reminder-schedule-row {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.reminder-dose-chip {
  font-weight: 500;
}

.reminder-time-row {
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.min-w-0 {
  min-width: 0;
}
</style>
