import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useReminderStore } from '~/store/reminder'

const mockUser = ref<{ uid: string } | null | undefined>(undefined)
const mockDocs = ref<any[]>([])
const mockPending = ref(true)
const mockError = ref<Error | undefined>(undefined)
const capturedQueryGetters: Array<() => unknown> = []

vi.mock('vuefire', () => ({
    useCurrentUser: () => mockUser,
    useCollection: (queryGetter: () => unknown) => {
        capturedQueryGetters.push(queryGetter)
        return Object.assign(mockDocs, {
            data: mockDocs,
            pending: mockPending,
            error: mockError,
        })
    },
}))

vi.mock('firebase/firestore', () => ({
    collection: vi.fn((_db, name) => ({ type: 'collection', name })),
    query: vi.fn((...args) => ({ type: 'query', args })),
    where: vi.fn((...args) => ({ type: 'where', args })),
    orderBy: vi.fn((...args) => ({ type: 'orderBy', args })),
}))

vi.mock('firebase/functions', () => ({
    httpsCallable: vi.fn(),
}))

vi.mock('@firebase/analytics', () => ({
    logEvent: vi.fn(),
}))

describe('useReminderStore', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        mockUser.value = undefined
        mockDocs.value = []
        mockPending.value = true
        mockError.value = undefined
        capturedQueryGetters.length = 0

        vi.stubGlobal('useNuxtApp', () => ({
            $functions: {},
            $analytics: null,
        }))
        vi.stubGlobal('useFirestore', () => ({}))
    })

    it('stays loading while auth resolves and returns null query for unauthenticated users', () => {
        const store = useReminderStore()
        expect(store.isLoading).toBe(true)
        expect(capturedQueryGetters[0]?.()).toBeNull()

        mockUser.value = null
        mockPending.value = false
        expect(store.isLoading).toBe(false)
        expect(capturedQueryGetters[0]?.()).toBeNull()
        expect(store.reminders).toEqual([])
    })

    it('reactively reflects pending -> done status changes and exposes error', () => {
        mockUser.value = { uid: 'user-1' }
        mockPending.value = false
        mockDocs.value = [
            {
                id: 'rem-1',
                userId: 'user-1',
                medName: 'Doliprane',
                sicknessName: 'Fever',
                quantity: 1,
                status: 'pending',
                scheduledTime: { toDate: () => new Date('2026-12-03T10:00:00Z') },
            },
        ]

        const store = useReminderStore()
        expect(capturedQueryGetters[0]?.()).toBeTruthy()
        expect(store.isLoading).toBe(false)
        expect(store.reminders[0]?.status).toBe('pending')
        expect(store.reminders[0]?.reminderId).toBe('rem-1')
        expect(store.reminders[0]?.scheduledTime).toBeInstanceOf(Date)

        // Simulate live Firestore snapshot transition without page refresh
        mockDocs.value = [
            {
                ...mockDocs.value[0],
                status: 'done',
            },
        ]
        expect(store.reminders[0]?.status).toBe('done')

        const err = new Error('permission-denied')
        mockError.value = err
        expect(store.error).toBe(err)
    })
})
