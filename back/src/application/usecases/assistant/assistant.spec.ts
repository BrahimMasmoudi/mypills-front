import { HandleAssistantMessage, AssistantUseCaseError } from './handle-assistant-message'
import { ConfirmAssistantAction } from './confirm-assistant-action'
import { ClearAssistantThread } from './clear-assistant-thread'
import { AssistantToolRegistry } from './tool-registry'
import { AssistantAiGateway } from '../../../domain/gateway/assistant-ai-gateway'
import { UsageGateway } from '../../../domain/gateway/usage-gateway'
import { AssistantThreadRepository } from '../../../domain/repositories/assistant/assistant-thread-repository'
import { UserRepository } from '../../../domain/repositories/user/user-repository'
import { MedicationRepository } from '../../../domain/repositories/medication/medication-repository'
import { ReminderRepository } from '../../../domain/repositories/reminder/reminder-repository'
import { CreateReminder } from '../reminder/create-reminder'
import { UpdateRemindersStatus } from '../reminder/update-reminders-status'
import { DeleteReminders } from '../reminder/delete-reminders'
import { AssistantActionPreview, UserRole } from '../../../domain/entities/assistant'
import { Medication } from '../../../domain/entities/medication'
import { Reminder } from '../../../domain/entities/reminder'

const superAuth = { uid: 'user-1', token: { email: 'user1@test.com' } } as any

function makeMed(overrides: Partial<Medication> = {}): Medication {
    return {
        medicationId: 'med-1',
        uid: 'user-1',
        bareCode: '123',
        name: 'Doliprane',
        expiryDate: new Date('2028-06-01'),
        status: 'valid',
        quantity: 16,
        unitsPerBox: 8,
        numberOfBoxes: 2,
        unit: 'pills',
        image: '',
        email: 'user1@test.com',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        ...overrides,
    }
}

function makeReminder(overrides: Partial<Reminder> = {}): Reminder {
    return {
        reminderId: 'rem-1',
        userId: 'user-1',
        medName: 'Doliprane',
        medicationId: 'med-1',
        sicknessName: 'Headache',
        quantity: 1,
        unit: 'pills',
        scheduledTime: new Date('2026-12-20T09:00:00.000Z'),
        status: 'pending',
        ...overrides,
    }
}

function createMocks(role: UserRole = 'super_user') {
    const userRepo: jest.Mocked<UserRepository> = {
        saveFcmToken: jest.fn(),
        getDeviceToken: jest.fn(),
        saveUser: jest.fn(),
        getUserRole: jest.fn().mockResolvedValue(role),
    }

    const usageGateway: jest.Mocked<UsageGateway> = {
        checkAndIncrementUsage: jest.fn().mockResolvedValue(undefined),
        releaseUsage: jest.fn().mockResolvedValue(undefined),
    }

    let storedPreview: AssistantActionPreview | null = null
    const threadRepo: jest.Mocked<AssistantThreadRepository> = {
        acquireLock: jest.fn().mockResolvedValue(true),
        releaseLock: jest.fn().mockResolvedValue(undefined),
        loadSlidingWindow: jest.fn().mockResolvedValue([]),
        saveTurnMessages: jest.fn().mockImplementation(async (_uid, _u, a) => {
            storedPreview = a.actionPreview ?? null
            return { userMessageId: 'u-1', assistantMessageId: 'a-1' }
        }),
        getMessageActionPreview: jest.fn().mockImplementation(async () => storedPreview),
        transitionActionStatus: jest.fn().mockImplementation(async (_uid, _mid, expected, next, result) => {
            if (!storedPreview || !expected.includes(storedPreview.status)) {
                return { transitioned: false, previousStatus: storedPreview?.status, actionPreview: storedPreview ?? undefined }
            }
            const prev = storedPreview.status
            storedPreview = { ...storedPreview, status: next, ...(result ? { result } : {}) }
            return { transitioned: true, previousStatus: prev, actionPreview: storedPreview }
        }),
        clearThread: jest.fn().mockResolvedValue(4),
    }

    const aiGateway: jest.Mocked<AssistantAiGateway> = {
        generateTurn: jest.fn(),
    }

    const medRepo: jest.Mocked<MedicationRepository> = {
        create: jest.fn().mockResolvedValue(undefined),
        get: jest.fn().mockResolvedValue(makeMed()),
        increment: jest.fn().mockResolvedValue(undefined),
        decrement: jest.fn().mockResolvedValue({ previousQuantity: 16, newQuantity: 14 }),
        delete: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        setExpiredStatus: jest.fn().mockResolvedValue({ updated: 0 }),
        list: jest.fn().mockResolvedValue([makeMed()]),
        fetchTunisianMedications: jest.fn().mockResolvedValue([]),
    }

    const reminderRepo: jest.Mocked<ReminderRepository> = {
        saveBatch: jest.fn().mockResolvedValue(undefined),
        getById: jest.fn().mockResolvedValue(makeReminder()),
        listByUserId: jest.fn().mockResolvedValue([makeReminder()]),
        updateRemindersStatus: jest.fn().mockResolvedValue(undefined),
        updateReminderTime: jest.fn().mockResolvedValue(undefined),
        nextId: jest.fn().mockReturnValue('rem-new'),
        delete: jest.fn().mockResolvedValue(undefined),
        findPendingIdsByMedication: jest.fn().mockResolvedValue([]),
    }

    const createReminderUC = { execute: jest.fn().mockResolvedValue(undefined) } as unknown as CreateReminder
    const updateStatusUC = { execute: jest.fn().mockResolvedValue([]) } as unknown as UpdateRemindersStatus
    const deleteRemindersUC = { execute: jest.fn().mockResolvedValue(undefined) } as unknown as DeleteReminders

    const registry = new AssistantToolRegistry(
        medRepo,
        reminderRepo,
        createReminderUC,
        updateStatusUC,
        deleteRemindersUC
    )

    const handleMsg = new HandleAssistantMessage(userRepo, usageGateway, threadRepo, aiGateway, registry)
    const confirmAction = new ConfirmAssistantAction(userRepo, threadRepo, registry)
    const clearThread = new ClearAssistantThread(userRepo, threadRepo)

    return {
        userRepo,
        usageGateway,
        threadRepo,
        aiGateway,
        medRepo,
        reminderRepo,
        createReminderUC,
        updateStatusUC,
        deleteRemindersUC,
        handleMsg,
        confirmAction,
        clearThread,
        setStoredPreview: (p: AssistantActionPreview | null) => {
            storedPreview = p
        },
    }
}

describe('Conversational Assistant Usecases', () => {
    it('rejects non-super_user accounts on chat, confirm, and clear', async () => {
        const { handleMsg, confirmAction, clearThread } = createMocks('normal')

        await expect(handleMsg.execute('hello', 'en', superAuth, 'req-1'))
            .rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
        await expect(confirmAction.execute('a-1', 'confirm', superAuth, 'req-2'))
            .rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
        await expect(clearThread.execute(superAuth, 'req-3'))
            .rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    })

    it('creates a medication through preview and confirmation', async () => {
        const { aiGateway, handleMsg, confirmAction, medRepo } = createMocks()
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
        const { aiGateway, handleMsg, confirmAction, medRepo } = createMocks()

        // Update medication
        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'updateMedication',
                args: { medicationId: 'med-1', expiryDate: '2029-01-01' },
            }],
        })
        await handleMsg.execute('Update Doliprane expiry', 'en', superAuth, 'req-1')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-2')
        expect(medRepo.update).toHaveBeenCalled()

        // Quantity adjustment
        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'updateMedicationQuantity',
                args: { medicationId: 'med-1', deltaUnits: -2 },
            }],
        })
        await handleMsg.execute('I used 2 pills', 'en', superAuth, 'req-3')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-4')
        expect(medRepo.decrement).toHaveBeenCalledWith(expect.anything(), superAuth, 2)

        // Delete medication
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

    it('creates, updates, and deletes reminders via confirmation', async () => {
        const { aiGateway, handleMsg, confirmAction, createReminderUC, reminderRepo, deleteRemindersUC } = createMocks()

        // Create reminder
        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'createReminder',
                args: {
                    medicationId: 'med-1',
                    sicknessName: 'Headache',
                    scheduledTime: '2026-12-20T09:00',
                    quantity: 1,
                },
            }],
        })
        await handleMsg.execute('Remind me tomorrow at 9 AM', 'en', superAuth, 'req-1')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-2')
        expect(createReminderUC.execute).toHaveBeenCalledTimes(1)

        // Update reminder
        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'updateReminder',
                args: { reminderId: 'rem-1', scheduledTime: '2026-12-20T10:00' },
            }],
        })
        await handleMsg.execute('Change reminder to 10 AM', 'en', superAuth, 'req-3')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-4')
        expect(reminderRepo.updateReminderTime).toHaveBeenCalledWith('rem-1', expect.any(Date), 'user-1')

        // Delete reminder
        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'deleteReminder',
                args: { reminderIds: ['rem-1'] },
            }],
        })
        await handleMsg.execute('Delete my reminder', 'en', superAuth, 'req-5')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-6')
        expect(deleteRemindersUC.execute).toHaveBeenCalledWith(['rem-1'], 'user-1')
    })

    it('returns clarification question without write preview when info is missing or ambiguous', async () => {
        const { aiGateway, handleMsg } = createMocks()
        aiGateway.generateTurn.mockResolvedValueOnce({
            text: 'Which month and day in 2028 does it expire?',
        })

        const res = await handleMsg.execute('Add Doliprane expiring 2028', 'en', superAuth, 'req-1')
        expect(res.assistantMessage.actionPreview).toBeUndefined()
        expect(res.assistantMessage.text).toContain('2028')
    })

    it('handles invalid tool arguments by feeding validation error back to Gemini', async () => {
        const { aiGateway, handleMsg } = createMocks()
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

    it('prevents accessing another user reminder or medication', async () => {
        const { aiGateway, handleMsg, reminderRepo } = createMocks()
        reminderRepo.getById.mockResolvedValueOnce(makeReminder({ userId: 'other-user' }))

        aiGateway.generateTurn
            .mockResolvedValueOnce({
                functionCalls: [{ name: 'deleteReminder', args: { reminderIds: ['rem-1'] } }],
            })
            .mockResolvedValueOnce({
                text: 'Reminder not found or unauthorized.',
            })

        const res = await handleMsg.execute('Delete rem-1', 'en', superAuth, 'req-1')
        expect(res.assistantMessage.actionPreview).toBeUndefined()
    })

    it('handles duplicate confirmation requests idempotently and rejects expired tokens', async () => {
        const { aiGateway, handleMsg, confirmAction, medRepo, setStoredPreview } = createMocks()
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
        const { aiGateway, handleMsg, usageGateway, confirmAction, medRepo, setStoredPreview } = createMocks()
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
        const { aiGateway, handleMsg, threadRepo, usageGateway } = createMocks()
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
