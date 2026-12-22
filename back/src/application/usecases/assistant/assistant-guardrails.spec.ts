import { AssistantUseCaseError } from './handle-assistant-message'
import { createAssistantMocks, superAuth } from './assistant-test-helpers'

describe('Assistant Guardrails, Validation & Errors', () => {
    it('rejects non-super_user accounts on chat, confirm, and clear', async () => {
        const { handleMsg, confirmAction, clearThread } = createAssistantMocks('normal')

        await expect(handleMsg.execute('hello', 'en', superAuth, 'req-1'))
            .rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
        await expect(confirmAction.execute('a-1', 'confirm', superAuth, 'req-2'))
            .rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
        await expect(clearThread.execute(superAuth, 'req-3'))
            .rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    })

    it('returns clarification question without write preview when info is missing or ambiguous', async () => {
        const { aiGateway, handleMsg } = createAssistantMocks()
        aiGateway.generateTurn.mockResolvedValueOnce({
            text: 'Which month and day in 2028 does it expire?',
        })

        const res = await handleMsg.execute('Add Doliprane expiring 2028', 'en', superAuth, 'req-1')
        expect(res.assistantMessage.actionPreview).toBeUndefined()
        expect(res.assistantMessage.text).toContain('2028')
    })

    it('handles invalid tool arguments by feeding validation error back to Gemini', async () => {
        const { aiGateway, handleMsg } = createAssistantMocks()
        aiGateway.generateTurn
            .mockResolvedValueOnce({
                functionCalls: [{
                    name: 'addMedication',
                    args: { name: 'Doliprane', numberOfBoxes: 2, unitsPerBox: 8, expiryDate: '2028' },
                }],
            })
            .mockResolvedValueOnce({
                text: 'Please provide a complete expiration date (YYYY-MM-DD).',
            })

        const res = await handleMsg.execute('Add Doliprane 2028', 'en', superAuth, 'req-1')
        expect(aiGateway.generateTurn).toHaveBeenCalledTimes(2)
        expect(res.assistantMessage.actionPreview).toBeUndefined()
    })

    it('handles duplicate confirmation requests idempotently and rejects expired tokens', async () => {
        const { aiGateway, handleMsg, confirmAction, medRepo, setStoredPreview } = createAssistantMocks()
        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'addMedication',
                args: { name: 'Doliprane', numberOfBoxes: 1, unitsPerBox: 8, expiryDate: '2028-06-01' },
            }],
        })
        await handleMsg.execute('Add Doliprane', 'en', superAuth, 'req-1')

        const first = await confirmAction.execute('a-1', 'confirm', superAuth, 'req-2')
        const second = await confirmAction.execute('a-1', 'confirm', superAuth, 'req-3')
        expect(first.status).toBe('consumed')
        expect(second.status).toBe('consumed')
        expect(medRepo.create).toHaveBeenCalledTimes(1)

        setStoredPreview({
            actionType: 'addMedication',
            summary: 'Add',
            args: {},
            status: 'pending',
            expiresAt: Date.now() - 1000,
        })
        await expect(confirmAction.execute('a-1', 'confirm', superAuth, 'req-4'))
            .rejects.toBeInstanceOf(AssistantUseCaseError)
    })

    it('refunds quota on AI provider failure and surfaces backend errors on confirm failure', async () => {
        const { aiGateway, handleMsg, usageGateway, confirmAction, medRepo, setStoredPreview } = createAssistantMocks()
        aiGateway.generateTurn.mockRejectedValueOnce(new Error('Gemini 503'))

        await expect(handleMsg.execute('Hello', 'en', superAuth, 'req-1'))
            .rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' })
        expect(usageGateway.releaseUsage).toHaveBeenCalledWith('user-1')

        setStoredPreview({
            actionType: 'addMedication',
            summary: 'Add Doliprane',
            args: { name: 'Doliprane', numberOfBoxes: 1, unitsPerBox: 8, expiryDate: '2028-06-01' },
            status: 'pending',
            expiresAt: Date.now() + 60000,
        })
        medRepo.create.mockRejectedValueOnce(new Error('Firestore down'))
        await expect(confirmAction.execute('a-1', 'confirm', superAuth, 'req-2'))
            .rejects.toMatchObject({ code: 'BACKEND_ERROR' })
    })

    it('strips [OFF_TOPIC] marker and blocks after 3 consecutive off-topic refusals', async () => {
        const { aiGateway, handleMsg, threadRepo, usageGateway } = createAssistantMocks()
        aiGateway.generateTurn.mockResolvedValueOnce({
            text: '[OFF_TOPIC] I can only help with medication inventory and reminders.',
        })

        const first = await handleMsg.execute('Write me a poem', 'en', superAuth, 'req-1')
        expect(first.assistantMessage.text).toBe('I can only help with medication inventory and reminders.')
        expect(first.assistantMessage.errorCode).toBe('VALIDATION_ERROR')

        threadRepo.loadSlidingWindow.mockResolvedValueOnce([
            { id: '1', role: 'assistant', text: 'Refusal 1', locale: 'en', schemaVersion: 1, createdAt: new Date(), errorCode: 'VALIDATION_ERROR' },
            { id: '2', role: 'assistant', text: 'Refusal 2', locale: 'en', schemaVersion: 1, createdAt: new Date(), errorCode: 'VALIDATION_ERROR' },
            { id: '3', role: 'assistant', text: 'Refusal 3', locale: 'en', schemaVersion: 1, createdAt: new Date(), errorCode: 'VALIDATION_ERROR' },
        ])

        await expect(handleMsg.execute('Another poem', 'en', superAuth, 'req-2'))
            .rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
        expect(aiGateway.generateTurn).toHaveBeenCalledTimes(1)
        expect(usageGateway.releaseUsage).toHaveBeenCalledWith('user-1')
    })
})
