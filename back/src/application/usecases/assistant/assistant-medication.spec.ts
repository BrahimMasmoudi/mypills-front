import { createAssistantMocks, superAuth } from './assistant-test-helpers'

describe('Assistant Medication Flows', () => {
    it('creates a medication through preview and confirmation', async () => {
        const { aiGateway, handleMsg, confirmAction, medRepo } = createAssistantMocks()
        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'addMedication',
                args: {
                    name: 'Doliprane',
                    numberOfBoxes: 2,
                    unitsPerBox: 8,
                    expiryDate: '2028-06-01',
                },
            }],
        })

        const chatRes = await handleMsg.execute('Add 2 boxes of Doliprane', 'en', superAuth, 'req-1')
        expect(chatRes.assistantMessage.actionPreview?.status).toBe('pending')
        expect(medRepo.create).not.toHaveBeenCalled()

        const confirmRes = await confirmAction.execute('a-1', 'confirm', superAuth, 'req-2')
        expect(confirmRes.status).toBe('consumed')
        expect(medRepo.create).toHaveBeenCalledTimes(1)
    })

    it('updates medication, deletes medication, and adjusts quantity', async () => {
        const { aiGateway, handleMsg, confirmAction, medRepo } = createAssistantMocks()

        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'updateMedication',
                args: { medicationId: 'med-1', expiryDate: '2029-01-01' },
            }],
        })
        await handleMsg.execute('Update Doliprane expiry', 'en', superAuth, 'req-1')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-2')
        expect(medRepo.update).toHaveBeenCalled()

        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'updateMedicationQuantity',
                args: { medicationId: 'med-1', deltaUnits: -2 },
            }],
        })
        await handleMsg.execute('I used 2 pills', 'en', superAuth, 'req-3')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-4')
        expect(medRepo.decrement).toHaveBeenCalledWith(expect.anything(), superAuth, 2)

        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'deleteMedication',
                args: { medicationIds: ['med-1'] },
            }],
        })
        await handleMsg.execute('Delete Doliprane', 'en', superAuth, 'req-5')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-6')
        expect(medRepo.delete).toHaveBeenCalledTimes(1)
    })
})
