import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { MessagePayload } from 'firebase/messaging'
import { useNotifications } from '~/composables/useNotifications'

const mockAddToast = vi.fn()
const mockRemoveToast = vi.fn()
const mockNavigateTo = vi.fn()
let capturedHandler: ((payload: MessagePayload) => void) | undefined

vi.mock('firebase/messaging', () => ({
    getToken: vi.fn(),
    onMessage: vi.fn((_messaging: unknown, cb: (payload: MessagePayload) => void) => {
        capturedHandler = cb
    }),
}))

vi.mock('firebase/functions', () => ({
    httpsCallable: vi.fn(),
}))

vi.mock('~/composables/useQueueToast', () => ({
    useQueueToast: () => ({
        addToast: mockAddToast,
        removeToast: mockRemoveToast,
    }),
}))

describe('useNotifications', () => {
    beforeEach(() => {
        capturedHandler = undefined
        mockAddToast.mockReset()
        mockAddToast.mockReturnValue(42)
        mockRemoveToast.mockReset()
        mockNavigateTo.mockReset()

        vi.stubGlobal('navigateTo', mockNavigateTo)
        vi.stubGlobal('useNuxtApp', () => ({
            $functions: {},
            $config: { public: { firebase: { cloudMessaging: { vapidKey: 'vapid' } } } },
            $messaging: {},
            $i18n: {
                t: (key: string, params?: Record<string, unknown>) =>
                    params ? `${key}:${JSON.stringify(params)}` : key,
            },
        }))
    })

    it('shows interactive success toast for explicit reminder messages', () => {
        const { listenForMessages } = useNotifications()
        listenForMessages()

        capturedHandler?.({
            data: {
                type: 'reminder',
                medName: 'Doliprane',
                quantity: '2',
                reminderId: 'rem-123',
            },
        } as MessagePayload)

        expect(mockAddToast).toHaveBeenCalledTimes(1)
        const [type, message, actions] = mockAddToast.mock.calls[0]!
        expect(type).toBe('success')
        expect(message).toContain('notification.title')
        expect(actions).toHaveLength(3)

        actions[0].onClick()
        expect(mockNavigateTo).toHaveBeenCalledWith('/reminders?action=confirm&reminderId=rem-123')
        expect(mockRemoveToast).toHaveBeenCalledWith(42)
    })

    it('shows warning toast with View action navigating to /medications for low_stock messages', () => {
        const { listenForMessages } = useNotifications()
        listenForMessages()

        capturedHandler?.({
            data: {
                type: 'low_stock',
                medName: 'Doliprane',
                quantity: '2',
            },
        } as MessagePayload)

        expect(mockAddToast).toHaveBeenCalledTimes(1)
        const [type, message, actions] = mockAddToast.mock.calls[0]!
        expect(type).toBe('warning')
        expect(message).toContain('meds.lowStockWarning')
        expect(actions).toHaveLength(1)
        expect(actions[0].label).toBe('notification.view')

        actions[0].onClick()
        expect(mockNavigateTo).toHaveBeenCalledWith('/medications')
        expect(mockRemoveToast).toHaveBeenCalledWith(42)

        mockAddToast.mockClear()
        capturedHandler?.({
            data: {
                type: 'low_stock',
                medName: 'Sirop',
                quantity: '15',
                unit: 'ml',
            },
        } as MessagePayload)
        expect(mockAddToast).toHaveBeenCalledWith(
            'warning',
            expect.stringContaining('meds.lowStockWarningMl'),
            expect.any(Array),
        )
    })

    it('shows plain info toast with no actions for standard Firebase Console notification messages', () => {
        const { listenForMessages } = useNotifications()
        listenForMessages()

        capturedHandler?.({
            notification: {
                title: 'System Update',
                body: 'New features are available.',
            },
            data: {},
        } as MessagePayload)

        expect(mockAddToast).toHaveBeenCalledTimes(1)
        expect(mockAddToast).toHaveBeenCalledWith('info', 'System Update — New features are available.')
    })

    it('shows plain info toast for data-only broadcast messages and ignores empty payloads', () => {
        const { listenForMessages } = useNotifications()
        listenForMessages()

        capturedHandler?.({
            data: {
                title: 'Maintenance Notice',
                body: 'Scheduled tonight.',
            },
        } as MessagePayload)

        expect(mockAddToast).toHaveBeenCalledWith('info', 'Maintenance Notice — Scheduled tonight.')

        mockAddToast.mockClear()
        capturedHandler?.({ data: {} } as MessagePayload)
        expect(mockAddToast).not.toHaveBeenCalled()
    })
})
