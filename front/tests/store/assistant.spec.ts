import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { ref } from 'vue'
import { useAssistantStore } from '~/store/assistant'

const mockCallable = vi.fn()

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
        isSuperUser: true,
    }),
}))

vi.stubGlobal('useNuxtApp', () => ({
    $functions: {},
}))

describe('useAssistantStore', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        mockCallable.mockReset()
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

    it('confirms and clears thread', async () => {
        mockCallable.mockResolvedValue({ data: { status: 'consumed' } })
        const store = useAssistantStore()

        expect(await store.confirmAction('m-1', 'confirm')).toBe(true)
        expect(await store.clearThread()).toBe(true)
    })
})
