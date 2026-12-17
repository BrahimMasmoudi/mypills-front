import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { collection, limitToLast, orderBy, query } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useCollection, useFirestore } from 'vuefire'
import type { AssistantErrorCode, AssistantLocale, AssistantMessage } from '~/types/assistant'
import { useUserStore } from './userStore'

export const useAssistantStore = defineStore('assistantStore', () => {
    const firestore = useFirestore()
    const userStore = useUserStore()

    const isSending = ref(false)
    const confirmingMessageId = ref<string | null>(null)
    const isClearing = ref(false)
    const errorCode = ref<AssistantErrorCode | null>(null)
    const lastFailedMessage = ref<string | null>(null)

    const messagesQuery = computed(() => {
        const uid = userStore.user?.uid
        if (!uid) return null
        return query(
            collection(firestore, `users/${uid}/assistantThreads/default/messages`),
            orderBy('createdAt', 'asc'),
            limitToLast(50)
        )
    })

    const { data: messages, pending: isLoadingHistory } = useCollection<AssistantMessage>(messagesQuery)

    function extractErrorCode(err: unknown): AssistantErrorCode {
        const detailsCode = (err as any)?.details?.code
        if (typeof detailsCode === 'string') {
            return detailsCode as AssistantErrorCode
        }
        const fbCode = (err as any)?.code
        if (fbCode === 'functions/permission-denied') return 'PERMISSION_DENIED'
        if (fbCode === 'functions/resource-exhausted') return 'QUOTA_EXCEEDED'
        if (fbCode === 'functions/invalid-argument') return 'VALIDATION_ERROR'
        if (fbCode === 'functions/unavailable') return 'FEATURE_DISABLED'
        return 'BACKEND_ERROR'
    }

    async function sendMessage(text: string, locale: AssistantLocale): Promise<boolean> {
        const trimmed = text.trim()
        if (!trimmed || isSending.value) return false

        isSending.value = true
        errorCode.value = null
        lastFailedMessage.value = null

        try {
            const { $functions } = useNuxtApp()
            const chatFn = httpsCallable($functions, 'assistantChat')
            await chatFn({ message: trimmed, locale })
            return true
        } catch (err) {
            errorCode.value = extractErrorCode(err)
            lastFailedMessage.value = trimmed
            return false
        } finally {
            isSending.value = false
        }
    }

    async function retryLastMessage(locale: AssistantLocale): Promise<boolean> {
        if (!lastFailedMessage.value) return false
        return await sendMessage(lastFailedMessage.value, locale)
    }

    async function confirmAction(messageId: string, action: 'confirm' | 'cancel'): Promise<boolean> {
        if (confirmingMessageId.value) return false

        confirmingMessageId.value = messageId
        errorCode.value = null

        try {
            const { $functions } = useNuxtApp()
            const confirmFn = httpsCallable($functions, 'assistantConfirm')
            await confirmFn({ messageId, action })
            return true
        } catch (err) {
            errorCode.value = extractErrorCode(err)
            return false
        } finally {
            confirmingMessageId.value = null
        }
    }

    async function clearThread(): Promise<boolean> {
        if (isClearing.value) return false

        isClearing.value = true
        errorCode.value = null

        try {
            const { $functions } = useNuxtApp()
            const clearFn = httpsCallable($functions, 'assistantClearThread')
            await clearFn({})
            lastFailedMessage.value = null
            return true
        } catch (err) {
            errorCode.value = extractErrorCode(err)
            return false
        } finally {
            isClearing.value = false
        }
    }

    return {
        messages,
        isLoadingHistory,
        isSending,
        confirmingMessageId,
        isClearing,
        errorCode,
        lastFailedMessage,
        sendMessage,
        retryLastMessage,
        confirmAction,
        clearThread,
    }
})
