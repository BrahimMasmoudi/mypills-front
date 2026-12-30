import { HandleAssistantMessage } from './handle-assistant-message'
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

export const superAuth = { uid: 'user-1', token: { email: 'user1@test.com' } } as any

export function makeMed(overrides: Partial<Medication> = {}): Medication {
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

export function makeReminder(overrides: Partial<Reminder> = {}): Reminder {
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

export function createAssistantMocks(role: UserRole = 'super_user') {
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
