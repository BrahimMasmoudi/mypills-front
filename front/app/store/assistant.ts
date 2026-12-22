import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { collection, limitToLast, orderBy, query } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useCollection, useFirestore } from 'vuefire'
import type {
    AssistantErrorCode,
    AssistantLocale,
    AssistantMessage,
    TemplateExecutionParams,
} from '~/types/assistant'
import type { Medication } from '~/types/medication'
import { useUserStore } from './userStore'
import { useMedicationsStore } from './medications'
import { useReminderStore } from './reminder'

const STORAGE_KEY_PREFIX = 'mypills_assistant_local_'

function toMillis(value: unknown): number {
    if (!value) return 0
    if (value instanceof Date) return value.getTime()
    if (typeof (value as { toDate?: () => Date }).toDate === 'function') {
        return (value as { toDate: () => Date }).toDate().getTime()
    }
    if (typeof (value as { seconds?: number }).seconds === 'number') {
        return (value as { seconds: number }).seconds * 1000
    }
    const parsed = new Date(value as string | number).getTime()
    return Number.isNaN(parsed) ? 0 : parsed
}

function formatDateShort(value: unknown): string {
    const ms = toMillis(value)
    if (!ms) return ''
    return new Date(ms).toISOString().split('T')[0] ?? ''
}

export const useAssistantStore = defineStore('assistantStore', () => {
    const firestore = useFirestore()
    const userStore = useUserStore()
    const medicationsStore = useMedicationsStore()
    const reminderStore = useReminderStore()

    const isSending = ref(false)
    const confirmingMessageId = ref<string | null>(null)
    const isClearing = ref(false)
    const errorCode = ref<AssistantErrorCode | null>(null)
    const lastFailedMessage = ref<string | null>(null)
    const localMessages = ref<AssistantMessage[]>([])

    const messagesQuery = computed(() => {
        const uid = userStore.user?.uid
        if (!uid || !userStore.isSuperUser) return null
        return query(
            collection(firestore, `users/${uid}/assistantThreads/default/messages`),
            orderBy('createdAt', 'asc'),
            limitToLast(50)
        )
    })

    const { data: messages, pending: isLoadingHistory } = useCollection<AssistantMessage>(messagesQuery)

    function storageKey(uid: string): string {
        return `${STORAGE_KEY_PREFIX}${uid}`
    }

    function loadLocalMessages(uid: string | undefined) {
        if (typeof localStorage === 'undefined' || !uid) {
            localMessages.value = []
            return
        }
        try {
            const raw = localStorage.getItem(storageKey(uid))
            if (!raw) {
                localMessages.value = []
                return
            }
            const parsed = JSON.parse(raw)
            if (Array.isArray(parsed)) {
                localMessages.value = parsed.map((m) => ({
                    ...m,
                    createdAt: new Date(m.createdAt),
                }))
            }
        } catch {
            localMessages.value = []
        }
    }

    function saveLocalMessages() {
        const uid = userStore.user?.uid
        if (typeof localStorage === 'undefined' || !uid) return
        try {
            localStorage.setItem(storageKey(uid), JSON.stringify(localMessages.value.slice(-40)))
        } catch {
            // Ignore storage quota errors
        }
    }

    watch(
        () => userStore.user?.uid,
        (uid, prevUid) => {
            if (!uid && prevUid && typeof localStorage !== 'undefined') {
                localStorage.removeItem(storageKey(prevUid))
            }
            loadLocalMessages(uid)
        },
        { immediate: true }
    )

    const allMessages = computed<AssistantMessage[]>(() => {
        const cloud = (messages.value ?? []).map((m) => ({ ...m, id: m.id, source: 'cloud' as const }))
        const local = localMessages.value.map((m) => ({ ...m, id: m.id, source: 'local' as const }))
        return [...cloud, ...local].sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt))
    })

    function pushLocalPair(userText: string, assistantMsg: Omit<AssistantMessage, 'id' | 'role' | 'createdAt' | 'schemaVersion' | 'source'>) {
        const now = Date.now()
        localMessages.value.push(
            {
                id: `local-u-${now}`,
                role: 'user',
                text: userText,
                locale: assistantMsg.locale,
                schemaVersion: 1,
                createdAt: new Date(now),
                source: 'local',
            },
            {
                id: `local-a-${now + 1}`,
                role: 'assistant',
                schemaVersion: 1,
                createdAt: new Date(now + 1),
                source: 'local',
                ...assistantMsg,
            }
        )
        saveLocalMessages()
    }

    async function ensureStoresHydrated() {
        if (!medicationsStore.medications || medicationsStore.medications.length === 0) {
            await medicationsStore.initMedications()
        }
    }

    async function executeReadTemplate(
        params: Extract<TemplateExecutionParams, { templateId: 'expiring' | 'reminders' }>,
        locale: AssistantLocale
    ): Promise<void> {
        errorCode.value = null
        await ensureStoresHydrated()

        if (params.templateId === 'expiring') {
            const now = Date.now()
            const cutoff = now + params.withinDays * 24 * 60 * 60 * 1000
            const meds = (medicationsStore.medications ?? []) as Medication[]
            const expiring = meds.filter((m) => {
                const expMs = toMillis(m.expiryDate)
                return expMs >= now && expMs <= cutoff
            })

            const userText = locale === 'fr'
                ? `Médicaments expirant dans les ${params.withinDays} jours`
                : `Medications expiring within ${params.withinDays} days`

            const assistantText = expiring.length === 0
                ? (locale === 'fr'
                    ? `Aucun médicament n'expire dans les ${params.withinDays} prochains jours.`
                    : `No medications expire within the next ${params.withinDays} days.`)
                : (locale === 'fr'
                    ? `Médicaments expirant dans ${params.withinDays} jours :\n`
                    : `Medications expiring within ${params.withinDays} days:\n`) +
                  expiring.map((m) => `• ${m.name} (${formatDateShort(m.expiryDate)})`).join('\n')

            pushLocalPair(userText, { text: assistantText, locale })
            return
        }

        const list = reminderStore.reminders ?? []
        const filtered = params.status === 'all'
            ? list
            : list.filter((r) => r.status === params.status)

        const userText = locale === 'fr'
            ? `Afficher les rappels (${params.status})`
            : `Show ${params.status} reminders`

        if (filtered.length === 0) {
            const emptyText = locale === 'fr'
                ? 'Aucun rappel trouvé pour ce filtre.'
                : 'No reminders found for this filter.'
            pushLocalPair(userText, { text: emptyText, locale })
            return
        }

        const items = filtered.slice(0, 15).map((r) => {
            const ms = toMillis(r.scheduledTime)
            const timeStr = ms
                ? new Date(ms).toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                })
                : ''
            return {
                reminderId: r.reminderId,
                medName: r.medName,
                quantity: r.quantity,
                unit: r.unit ?? 'pills',
                scheduledTime: timeStr,
                status: r.status,
            }
        })

        const summaryText = locale === 'fr'
            ? `${filtered.length} rappel${filtered.length > 1 ? 's' : ''} trouvé${filtered.length > 1 ? 's' : ''}`
            : `${filtered.length} reminder${filtered.length > 1 ? 's' : ''} found`

        pushLocalPair(userText, { text: summaryText, locale, reminders: items })
    }

    async function executeWriteTemplate(
        params: Extract<TemplateExecutionParams, { templateId: 'updateStock' }>,
        locale: AssistantLocale
    ): Promise<boolean> {
        errorCode.value = null
        await ensureStoresHydrated()

        const meds = (medicationsStore.medications ?? []) as Medication[]
        const med = meds.find((m) => m.medicationId === params.medicationId)
        if (!med) {
            errorCode.value = 'VALIDATION_ERROR'
            return false
        }

        const pillCount = params.unitType === 'boxes'
            ? params.amount * (med.unitsPerBox ?? 1)
            : params.amount

        const userText = locale === 'fr'
            ? `J'ai ${params.direction === 'used' ? 'pris' : 'ajouté'} ${params.amount} ${params.unitType === 'boxes' ? 'boîte(s)' : 'unité(s)'} de ${med.name}`
            : `I ${params.direction === 'used' ? 'used' : 'added'} ${params.amount} ${params.unitType} of ${med.name}`

        isSending.value = true
        try {
            if (params.direction === 'used') {
                await medicationsStore.decrementPills(med, pillCount)
            } else {
                await medicationsStore.incrementPills(med, pillCount)
            }

            const assistantText = locale === 'fr'
                ? `Stock mis à jour pour ${med.name} (${params.direction === 'used' ? '-' : '+'}${pillCount} unité(s)).`
                : `Stock updated for ${med.name} (${params.direction === 'used' ? '-' : '+'}${pillCount} unit(s)).`

            pushLocalPair(userText, { text: assistantText, locale })
            return true
        } catch {
            errorCode.value = 'BACKEND_ERROR'
            return false
        } finally {
            isSending.value = false
        }
    }

    async function proposeLocalDelete(
        params: Extract<TemplateExecutionParams, { templateId: 'deleteMedication' }>,
        locale: AssistantLocale
    ): Promise<boolean> {
        errorCode.value = null
        await ensureStoresHydrated()

        const meds = (medicationsStore.medications ?? []) as Medication[]
        const med = meds.find((m) => m.medicationId === params.medicationId)
        if (!med) {
            errorCode.value = 'VALIDATION_ERROR'
            return false
        }

        const userText = locale === 'fr'
            ? `Supprimer ${med.name}`
            : `Delete ${med.name}`

        const summary = locale === 'fr'
            ? `Supprimer définitivement ${med.name} de votre armoire`
            : `Permanently delete ${med.name} from your cabinet`

        const assistantText = locale === 'fr'
            ? `Action proposée : ${summary}. Veuillez confirmer ou annuler ci-dessous.`
            : `Proposed action: ${summary}. Please confirm or cancel below.`

        pushLocalPair(userText, {
            text: assistantText,
            locale,
            actionPreview: {
                actionType: 'deleteMedication',
                summary,
                args: { medicationId: med.medicationId },
                targetIds: [med.medicationId],
                status: 'pending',
                expiresAt: Date.now() + 10 * 60 * 1000,
                localAction: {
                    storeAction: 'deletePills',
                    medicationId: med.medicationId,
                },
            },
        })
        return true
    }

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

        const localTarget = localMessages.value.find((m) => m.id === messageId)
        if (localTarget?.actionPreview?.localAction) {
            if (localTarget.actionPreview.status !== 'pending') return false

            if (action === 'cancel') {
                localTarget.actionPreview.status = 'cancelled'
                saveLocalMessages()
                return true
            }

            confirmingMessageId.value = messageId
            localTarget.actionPreview.status = 'executing'
            errorCode.value = null

            try {
                const medId = localTarget.actionPreview.localAction.medicationId
                const meds = (medicationsStore.medications ?? []) as Medication[]
                const med = meds.find((m) => m.medicationId === medId)
                if (!med) {
                    localTarget.actionPreview.status = 'failed'
                    errorCode.value = 'TOKEN_CONFLICT'
                    saveLocalMessages()
                    return false
                }
                await medicationsStore.deletePills(med)
                localTarget.actionPreview.status = 'consumed'
                saveLocalMessages()
                return true
            } catch {
                localTarget.actionPreview.status = 'failed'
                errorCode.value = 'BACKEND_ERROR'
                saveLocalMessages()
                return false
            } finally {
                confirmingMessageId.value = null
            }
        }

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
            localMessages.value = []
            saveLocalMessages()
            if (userStore.isSuperUser) {
                const { $functions } = useNuxtApp()
                const clearFn = httpsCallable($functions, 'assistantClearThread')
                await clearFn({})
            }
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
        allMessages,
        localMessages,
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
        executeReadTemplate,
        executeWriteTemplate,
        proposeLocalDelete,
    }
})
