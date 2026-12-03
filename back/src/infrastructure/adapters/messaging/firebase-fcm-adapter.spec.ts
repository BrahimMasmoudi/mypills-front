import { FirebaseFcmAdapter } from './firebase-fcm-adapter'

const mockSend = jest.fn()

jest.mock('firebase-admin/messaging', () => ({
    getMessaging: () => ({
        send: mockSend,
    }),
}))

describe('FirebaseFcmAdapter', () => {
    let adapter: FirebaseFcmAdapter

    beforeEach(() => {
        adapter = new FirebaseFcmAdapter()
        mockSend.mockReset()
        mockSend.mockResolvedValue('msg-id-1')
    })

    it('sends medication reminder with explicit type "reminder"', async () => {
        await adapter.sendMedicationReminder('fcm-token-1', 'Doliprane', 'med-1', '2', 'rem-1')

        expect(mockSend).toHaveBeenCalledTimes(1)
        expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({
            token: 'fcm-token-1',
            data: {
                type: 'reminder',
                medName: 'Doliprane',
                medicationId: 'med-1',
                quantity: '2',
                reminderId: 'rem-1',
            },
        }))
    })

    it('sends low stock notification with explicit type "low_stock"', async () => {
        await adapter.sendLowStockNotification('fcm-token-2', 'Doliprane', 3, 'ml')

        expect(mockSend).toHaveBeenCalledTimes(1)
        expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({
            token: 'fcm-token-2',
            data: {
                type: 'low_stock',
                medName: 'Doliprane',
                quantity: '3',
                unit: 'ml',
            },
        }))
    })
})
