import { describe, it, expect, vi, beforeEach } from 'vitest'

let backgroundHandler: ((payload: any) => any) | undefined
let clickListener: ((event: any) => void) | undefined
let capturedNavigationOptions: any

const mockShowNotification = vi.fn()
const mockMatchAll = vi.fn()
const mockOpenWindow = vi.fn()

vi.mock('workbox-core', () => ({
    clientsClaim: vi.fn(),
}))

vi.mock('workbox-precaching', () => ({
    precacheAndRoute: vi.fn(),
    cleanupOutdatedCaches: vi.fn(),
    createHandlerBoundToURL: vi.fn(() => () => {}),
}))

vi.mock('workbox-routing', () => ({
    registerRoute: vi.fn(),
    NavigationRoute: vi.fn(function (this: any, _handler: any, options?: any) {
        capturedNavigationOptions = options
    }),
}))

vi.mock('firebase/app', () => ({
    initializeApp: vi.fn(() => ({})),
}))

vi.mock('firebase/messaging/sw', () => ({
    getMessaging: vi.fn(() => ({})),
    onBackgroundMessage: vi.fn((_messaging: any, cb: (payload: any) => any) => {
        backgroundHandler = cb
    }),
}))

describe('service worker notification switch', () => {
    beforeEach(async () => {
        vi.resetModules()
        backgroundHandler = undefined
        clickListener = undefined
        capturedNavigationOptions = undefined
        mockShowNotification.mockReset()
        mockMatchAll.mockReset()
        mockOpenWindow.mockReset()

        vi.stubGlobal('self', {
            __WB_MANIFEST: [],
            skipWaiting: vi.fn(),
            registration: {
                scope: 'https://mypills.app/',
                showNotification: mockShowNotification,
            },
            addEventListener: vi.fn((event: string, cb: (e: any) => void) => {
                if (event === 'notificationclick') {
                    clickListener = cb
                }
            }),
        })
        vi.stubGlobal('clients', {
            matchAll: mockMatchAll,
            openWindow: mockOpenWindow,
        })
        vi.stubGlobal('navigator', { language: 'en-US' })

        await import('../../server-worker/sw.js')
    })

    it('registers NavigationRoute without /reminders denylist', () => {
        expect(capturedNavigationOptions).toBeUndefined()
    })

    it('renders reminder notification only when payload.data.type is "reminder"', async () => {
        await backgroundHandler?.({
            data: { type: 'reminder', medName: 'Doliprane', quantity: '2', reminderId: 'r-1' },
        })

        expect(mockShowNotification).toHaveBeenCalledWith(
            'Medication Time 💊',
            expect.objectContaining({
                body: 'Take 2x Doliprane',
                data: expect.objectContaining({ type: 'reminder', reminderId: 'r-1' }),
            }),
        )
    })

    it('renders low_stock notification when payload.data.type is "low_stock"', async () => {
        await backgroundHandler?.({
            data: { type: 'low_stock', medName: 'Doliprane', quantity: '2' },
        })

        expect(mockShowNotification).toHaveBeenCalledWith(
            'Low Stock Warning ⚠️',
            expect.objectContaining({
                body: 'You only have 2 pills of Doliprane left. Please restock soon!',
            }),
        )

        mockShowNotification.mockClear()
        await backgroundHandler?.({
            data: { type: 'low_stock', medName: 'Sirop', quantity: '15', unit: 'ml' },
        })
        expect(mockShowNotification).toHaveBeenCalledWith(
            'Low Stock Warning ⚠️',
            expect.objectContaining({
                body: 'You only have 15 ml of Sirop left. Please restock soon!',
            }),
        )
    })

    it('skips showNotification when standard Firebase Console payload.notification is present', async () => {
        await backgroundHandler?.({
            notification: { title: 'Hello', body: 'World' },
            data: {},
        })

        expect(mockShowNotification).not.toHaveBeenCalled()
    })

    it('shows plain notification without buttons for data-only broadcasts and ignores empty payloads', async () => {
        await backgroundHandler?.({
            data: { title: 'Notice', body: 'Check your cabinet' },
        })

        expect(mockShowNotification).toHaveBeenCalledWith('Notice', {
            body: 'Check your cabinet',
            icon: '/icon_x192.png',
            data: { title: 'Notice', body: 'Check your cabinet', type: 'broadcast' },
        })

        mockShowNotification.mockClear()
        await backgroundHandler?.({ data: {} })
        expect(mockShowNotification).not.toHaveBeenCalled()
    })

    it('routes reminder clicks to /reminders?action=confirm and non-reminder clicks to /medications', async () => {
        mockMatchAll.mockResolvedValue([])

        let waitPromise: Promise<any> | undefined
        clickListener?.({
            notification: {
                close: vi.fn(),
                data: { type: 'reminder', reminderId: 'rem-99' },
            },
            waitUntil: (p: Promise<any>) => { waitPromise = p },
        })
        await waitPromise
        expect(mockOpenWindow).toHaveBeenCalledWith(
            expect.stringMatching(/^https:\/\/mypills\.app\/reminders\?action=confirm&reminderId=rem-99&t=\d+$/),
        )

        mockOpenWindow.mockClear()
        clickListener?.({
            notification: {
                close: vi.fn(),
                data: { FCM_MSG: { data: {} } },
            },
            waitUntil: (p: Promise<any>) => { waitPromise = p },
        })
        await waitPromise
        expect(mockOpenWindow).toHaveBeenCalledWith('https://mypills.app/medications')

        mockOpenWindow.mockClear()
        clickListener?.({
            notification: {
                close: vi.fn(),
                data: { type: 'low_stock' },
            },
            waitUntil: (p: Promise<any>) => { waitPromise = p },
        })
        await waitPromise
        expect(mockOpenWindow).toHaveBeenCalledWith('https://mypills.app/medications')
    })
})
