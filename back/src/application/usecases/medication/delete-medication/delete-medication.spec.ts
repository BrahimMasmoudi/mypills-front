import { DeleteMedication } from './delete-medication'
import { MedicationRepository } from '../../../../domain/repositories/medication/medication-repository'
import { ReminderRepository } from '../../../../domain/repositories/reminder/reminder-repository'
import { Medication } from '../../../../domain/entities/medication'
import { AuthData } from 'firebase-functions/v2/tasks'

describe('DeleteMedication Use Case', () => {
    const mockAuth: AuthData = {
        uid: 'user-123',
        token: {
            uid: 'user-123',
            email: 'test@example.com',
        },
    } as any

    const createMedication = (overrides?: Partial<Medication>): Medication => ({
        medicationId: 'med-unique-123',
        uid: 'user-123',
        bareCode: '3400934913154',
        name: 'Doliprane 1000mg',
        expiryDate: new Date('2026-12-31T23:59:59Z'),
        status: 'valid',
        quantity: 10,
        unitsPerBox: 10,
        numberOfBoxes: 1,
        image: 'https://firebasestorage.googleapis.com/.../doliprane.png',
        email: 'user@example.com',
        updatedAt: new Date(),
        createdAt: new Date(),
        ...overrides,
    })

    const createMockMedRepo = (existing?: Medication | null): jest.Mocked<MedicationRepository> => ({
        create: jest.fn().mockResolvedValue(undefined),
        increment: jest.fn().mockResolvedValue(undefined),
        decrement: jest.fn().mockResolvedValue({ previousQuantity: 10, newQuantity: 9 }),
        delete: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        setExpiredStatus: jest.fn().mockResolvedValue({ updated: 0 }),
        fetchTunisianMedications: jest.fn().mockResolvedValue([]),
        get: jest.fn().mockResolvedValue(existing ?? null),
        list: jest.fn().mockResolvedValue([]),
    })

    const createMockReminderRepo = (pendingIds: string[] = []): jest.Mocked<ReminderRepository> => ({
        saveBatch: jest.fn().mockResolvedValue(undefined),
        getById: jest.fn().mockResolvedValue(null),
        listByUserId: jest.fn().mockResolvedValue([]),
        updateRemindersStatus: jest.fn().mockResolvedValue(undefined),
        updateReminderTime: jest.fn().mockResolvedValue(undefined),
        nextId: jest.fn().mockReturnValue('id-1'),
        delete: jest.fn().mockResolvedValue(undefined),
        findPendingIdsByMedication: jest.fn().mockResolvedValue(pendingIds),
    })

    it('deletes pending reminders before soft-deleting the medication', async () => {
        const medication = createMedication()
        const mockRepo = createMockMedRepo(medication)
        const mockReminderRepo = createMockReminderRepo(['rem-1', 'rem-2'])
        const useCase = new DeleteMedication(mockRepo, mockReminderRepo)

        await useCase.execute(medication, mockAuth)

        expect(mockRepo.get).toHaveBeenCalledWith('med-unique-123', mockAuth)
        expect(mockReminderRepo.findPendingIdsByMedication).toHaveBeenCalledWith('user-123', 'med-unique-123')
        expect(mockReminderRepo.delete).toHaveBeenCalledWith(['rem-1', 'rem-2'])
        expect(mockRepo.delete).toHaveBeenCalledWith(medication, mockAuth)

        const reminderDeleteOrder = mockReminderRepo.delete.mock.invocationCallOrder[0]
        const medDeleteOrder = mockRepo.delete.mock.invocationCallOrder[0]
        expect(reminderDeleteOrder).toBeLessThan(medDeleteOrder)
    })

    it('is a no-op when the medication is already disabled', async () => {
        const disabledMed = createMedication({ status: 'disabled' })
        const mockRepo = createMockMedRepo(disabledMed)
        const mockReminderRepo = createMockReminderRepo(['rem-1'])
        const useCase = new DeleteMedication(mockRepo, mockReminderRepo)

        await useCase.execute(disabledMed, mockAuth)

        expect(mockReminderRepo.findPendingIdsByMedication).not.toHaveBeenCalled()
        expect(mockReminderRepo.delete).not.toHaveBeenCalled()
        expect(mockRepo.delete).not.toHaveBeenCalled()
    })

    it('leaves medication untouched if deleting pending reminders fails', async () => {
        const medication = createMedication()
        const mockRepo = createMockMedRepo(medication)
        const mockReminderRepo = createMockReminderRepo(['rem-1'])
        mockReminderRepo.delete.mockRejectedValueOnce(new Error('Task cleanup failed'))
        const useCase = new DeleteMedication(mockRepo, mockReminderRepo)

        await expect(useCase.execute(medication, mockAuth)).rejects.toThrow('Task cleanup failed')
        expect(mockRepo.delete).not.toHaveBeenCalled()
    })
})
