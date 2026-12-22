import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { ref } from 'vue'
import { useAssistantStore } from '~/store/assistant'

const mockCallable = vi.fn()
const mockDecrementPills = vi.fn()
const mockIncrementPills = vi.fn()
const mockDeletePills = vi.fn()
const mockInitMedications = vi.fn()
const mockIsSuperUser = ref(true)

const sampleMed = {
    medicationId: 'med-1',
    uid: 'user-1',
    bareCode: '123',
    name: 'Doliprane',
    expiryDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    expired: false,
    quantity: 16,
    unitsPerBox: 8,
    numberOfBoxes: 2,
    unit: 'pills' as const,
    image: '',
    email: 'user1@test.com',
    createdAt: new Date(),
    updatedAt: new Date(),
}

vi.mock('firebase/functions', () => ({
    httpsCallable: () => mockCallable,
}))

vi.mock('firebase/firestore', () => ({
    collection: vi.fn(),
    query: vi.fn(),
    orderBy: vi.fn(),
    limitToLast: vi.fn(),
}))

vi.mock('vuefire', () => ({
    useFirestore: () => ({}),
    useCollection: () => ({ data: ref([]), pending: ref(false) }),
}))

vi.mock('~/store/userStore', () => ({
    useUserStore: () => ({
        user: { uid: 'user-1' },
        get isSuperUser() {
            return mockIsSuperUser.value
        },
    }),
}))

vi.mock('~/store/medications', () => ({
    useMedicationsStore: () => ({
        medications: [sampleMed],
        initMedications: mockInitMedications,
        decrementPills: mockDecrementPills,
        incrementPills: mockIncrementPills,
        deletePills: mockDeletePills,
    }),
}))

vi.mock('~/store/reminder', () => ({
    useReminderStore: () => ({
        reminders: [
            {
                reminderId: 'rem-1',
                medName: 'Doliprane',
                quantity: 1,
                unit: 'pills',
                scheduledTime: new Date(),
                status: 'pending',
            },
        ],
    }),
}))

vi.stubGlobal('useNuxtApp', () => ({
    $functions: {},
}))

describe('useAssistantStore', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        mockCallable.mockReset()
        mockDecrementPills.mockReset()
        mockIncrementPills.mockReset()
        mockDeletePills.mockReset()
        mockIsSuperUser.value = true
    })

    it('sends a message successfully and clears error state', async () => {
        mockCallable.mockResolvedValueOnce({ data: { messageId: 'm-1' } })
        const store = useAssistantStore()

        const ok = await store.sendMessage('Show inventory', 'en')
        expect(ok).toBe(true)
        expect(store.errorCode).toBeNull()
        expect(store.lastFailedMessage).toBeNull()
    })

    it('stores errorCode and lastFailedMessage on failure and supports retry', async () => {
        mockCallable.mockRejectedValueOnce({ details: { code: 'AI_PROVIDER_ERROR' } })
        const store = useAssistantStore()

        const ok = await store.sendMessage('Add Doliprane', 'fr')
        expect(ok).toBe(false)
        expect(store.errorCode).toBe('AI_PROVIDER_ERROR')
        expect(store.lastFailedMessage).toBe('Add Doliprane')

        mockCallable.mockResolvedValueOnce({ data: { messageId: 'm-2' } })
        const retried = await store.retryLastMessage('fr')
        expect(retried).toBe(true)
        expect(store.errorCode).toBeNull()
    })

    it('executes $0 read templates locally without calling Cloud Functions', async () => {
        const store = useAssistantStore()

        await store.executeReadTemplate({ templateId: 'expiring', withinDays: 30 }, 'en')
        await store.executeReadTemplate({ templateId: 'reminders', status: 'pending' }, 'en')

        expect(mockCallable).not.toHaveBeenCalled()
        expect(store.allMessages).toHaveLength(4)
        expect(store.allMessages[1]?.text).toContain('Doliprane')
        expect(store.allMessages[3]?.text).toContain('1 reminder found')
        expect(store.allMessages[3]?.reminders?.[0]?.medName).toBe('Doliprane')
        expect(store.allMessages[3]?.reminders?.[0]?.status).toBe('pending')
    })

    it('executes $0 stock update template directly via medicationsStore', async () => {
        mockDecrementPills.mockResolvedValueOnce({})
        const store = useAssistantStore()

        const ok = await store.executeWriteTemplate(
            {
                templateId: 'updateStock',
                direction: 'used',
                amount: 2,
                unitType: 'boxes',
                medicationId: 'med-1',
            },
            'en'
        )

        expect(ok).toBe(true)
        expect(mockDecrementPills).toHaveBeenCalledWith(sampleMed, 16)
        expect(mockCallable).not.toHaveBeenCalled()
    })

    it('proposes and confirms local delete via AssistantActionCard', async () => {
        mockDeletePills.mockResolvedValueOnce({})
        const store = useAssistantStore()

        await store.proposeLocalDelete({ templateId: 'deleteMedication', medicationId: 'med-1' }, 'en')
        const assistantMsg = store.allMessages[1]
        expect(assistantMsg?.actionPreview?.status).toBe('pending')

        const confirmed = await store.confirmAction(assistantMsg!.id, 'confirm')
        expect(confirmed).toBe(true)
        expect(mockDeletePills).toHaveBeenCalledWith(sampleMed)
        expect(store.allMessages[1]?.actionPreview?.status).toBe('consumed')
        expect(mockCallable).not.toHaveBeenCalled()
    })

    it('skips backend clearThread for non-super_user accounts', async () => {
        mockIsSuperUser.value = false
        const store = useAssistantStore()

        await store.executeReadTemplate({ templateId: 'expiring', withinDays: 30 }, 'en')
        expect(store.allMessages).toHaveLength(2)

        const cleared = await store.clearThread()
        expect(cleared).toBe(true)
        expect(store.allMessages).toHaveLength(0)
        expect(mockCallable).not.toHaveBeenCalled()
    })
})
