import { UpdateRemindersStatus } from './update-reminders-status'
import { ReminderRepository } from '../../../domain/repositories/reminder/reminder-repository'
import { TaskSchedulerPort } from '../../../domain/gateway/scheduler/task-scheduler-port'
import { MedicationRepository } from '../../../domain/repositories/medication/medication-repository'
import { UserRepository } from '../../../domain/repositories/user/user-repository'
import { NotificationGateway } from '../../../domain/gateway/scheduler/notification-gateway'

describe('UpdateRemindersStatus Use Case', () => {
    let mockRepo: jest.Mocked<ReminderRepository>
    let mockScheduler: jest.Mocked<TaskSchedulerPort>
    let mockMedicationRepo: jest.Mocked<MedicationRepository>
    let mockUserRepo: jest.Mocked<UserRepository>
    let mockNotificationGateway: jest.Mocked<NotificationGateway>
    let useCase: UpdateRemindersStatus

    beforeEach(() => {
        mockRepo = {
            nextId: jest.fn(),
            saveBatch: jest.fn(),
            getById: jest.fn().mockImplementation((id) => Promise.resolve({
                reminderId: id,
                scheduledTime: new Date('2026-02-10T10:00:00Z'),
                userId: 'u1',
                medName: 'm1',
                medicationId: 'med-1',
                quantity: 1,
                status: 'pending',
            })),
            updateRemindersStatus: jest.fn().mockResolvedValue(undefined),
            delete: jest.fn(),
        } as any

        mockScheduler = {
            scheduleNotificationTask: jest.fn(),
            cancelNotificationTask: jest.fn().mockResolvedValue(undefined),
        }

        mockMedicationRepo = {
            get: jest.fn().mockResolvedValue({ name: 'm1', quantity: 10, unit: 'pills' } as any),
            decrement: jest.fn().mockResolvedValue({ previousQuantity: 10, newQuantity: 9 }),
        } as any

        mockUserRepo = {
            getDeviceToken: jest.fn().mockResolvedValue('token-123'),
        } as any

        mockNotificationGateway = {
            sendMedicationReminder: jest.fn(),
            sendLowStockNotification: jest.fn().mockResolvedValue(undefined),
        }

        useCase = new UpdateRemindersStatus(mockRepo, mockScheduler, mockMedicationRepo, mockUserRepo, mockNotificationGateway)
    })

    it('should call the repository updateRemindersStatus method with correct IDs and status', async () => {
        // Arrange
        const mockIds = ['rem-1', 'rem-2']
        const status = 'done'

        // Act
        await useCase.execute(mockIds, status)

        // Assert
        expect(mockRepo.updateRemindersStatus).toHaveBeenCalledWith(mockIds, status, undefined)
    })

    it('should cancel tasks when status is done', async () => {
        // Arrange
        const mockIds = ['rem-1', 'rem-2']

        // Act
        await useCase.execute(mockIds, 'done')

        // Assert
        expect(mockScheduler.cancelNotificationTask).toHaveBeenCalledTimes(2)
        expect(mockScheduler.cancelNotificationTask).toHaveBeenCalledWith('rem-1', new Date('2026-02-10T10:00:00Z'))
        expect(mockScheduler.cancelNotificationTask).toHaveBeenCalledWith('rem-2', new Date('2026-02-10T10:00:00Z'))
    })

    it('should propagate errors if the repository update fails', async () => {
        // Arrange
        const mockIds = ['id-1']
        const status = 'failed'
        const errorMessage = 'Firestore write failed'
        mockRepo.updateRemindersStatus.mockRejectedValue(new Error(errorMessage))

        // Act & Assert
        await expect(useCase.execute(mockIds, status)).rejects.toThrow(errorMessage)
    })

    it('should handle different statuses correctly', async () => {
        // Arrange
        const mockIds = ['id-999']
        const status = 'failed'

        // Act
        await useCase.execute(mockIds, status)

        // Assert
        expect(mockRepo.updateRemindersStatus).toHaveBeenCalledWith(mockIds, 'failed', undefined)
    })

    it('should decrement inventory when status is done', async () => {
        // Arrange
        const mockIds = ['rem-1']

        // Act
        await useCase.execute(mockIds, 'done')

        // Assert
        expect(mockMedicationRepo.decrement).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'm1' }),
            expect.any(Object),
            1
        )
    })

    it('should send low stock notification when quantity <= 3 and not in app', async () => {
        // Arrange
        const mockIds = ['rem-1']
        mockMedicationRepo.get.mockResolvedValueOnce({ name: 'm1', quantity: 4, unit: 'pills' } as any)
        mockMedicationRepo.decrement.mockResolvedValueOnce({ previousQuantity: 4, newQuantity: 3 })

        // Act
        await useCase.execute(mockIds, 'done', false)

        // Assert
        expect(mockNotificationGateway.sendLowStockNotification).toHaveBeenCalledWith('token-123', 'm1', 3, 'pills')
    })

    it('should still complete and decrement inventory if cancelling a notification task throws', async () => {
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
        mockScheduler.cancelNotificationTask.mockRejectedValueOnce(new Error('NOT_FOUND'))
        mockMedicationRepo.get.mockResolvedValueOnce({ name: 'm1', quantity: 4, unit: 'pills' } as any)
        mockMedicationRepo.decrement.mockResolvedValueOnce({ previousQuantity: 4, newQuantity: 3 })

        const result = await useCase.execute(['rem-1'], 'done', true)

        expect(mockRepo.updateRemindersStatus).toHaveBeenCalledWith(['rem-1'], 'done', undefined)
        expect(mockMedicationRepo.decrement).toHaveBeenCalledTimes(1)
        expect(result).toContainEqual({ medicationName: 'm1', remainingQuantity: 3, unit: 'pills' })
        expect(warnSpy).toHaveBeenCalled()
        warnSpy.mockRestore()
    })

    it('should NOT send low stock notification when in app', async () => {
        // Arrange
        const mockIds = ['rem-1']
        mockMedicationRepo.get.mockResolvedValueOnce({ name: 'm1', quantity: 4, unit: 'pills' } as any)
        mockMedicationRepo.decrement.mockResolvedValueOnce({ previousQuantity: 4, newQuantity: 3 })

        // Act
        const result = await useCase.execute(mockIds, 'done', true)

        // Assert
        expect(mockNotificationGateway.sendLowStockNotification).not.toHaveBeenCalled()
        expect(result).toContainEqual({ medicationName: 'm1', remainingQuantity: 3, unit: 'pills' })
    })

    it('triggers low stock once when crossing ml threshold and stays silent when already at or below threshold', async () => {
        mockRepo.getById.mockResolvedValue({
            reminderId: 'rem-ml',
            scheduledTime: new Date('2026-02-10T10:00:00Z'),
            userId: 'u1',
            medName: 'Sirop',
            medicationId: 'med-ml',
            quantity: 10,
            status: 'pending',
        } as any)
        mockMedicationRepo.get.mockResolvedValue({
            name: 'Sirop',
            quantity: 25,
            unitsPerBox: 150,
            unit: 'ml',
        } as any)
        mockMedicationRepo.decrement
            .mockResolvedValueOnce({ previousQuantity: 25, newQuantity: 15 })
            .mockResolvedValueOnce({ previousQuantity: 0, newQuantity: 0 })

        // Threshold for 150 ml bottle, 10 ml dose = max(15, 20, round(150 * 0.15) = 23) = 23
        const firstResult = await useCase.execute(['rem-ml'], 'done', false)
        expect(firstResult).toEqual([{ medicationName: 'Sirop', remainingQuantity: 15, unit: 'ml' }])
        expect(mockNotificationGateway.sendLowStockNotification).toHaveBeenCalledWith('token-123', 'Sirop', 15, 'ml')

        mockNotificationGateway.sendLowStockNotification.mockClear()
        const repeatedResult = await useCase.execute(['rem-ml'], 'done', false)
        expect(repeatedResult).toEqual([])
        expect(mockNotificationGateway.sendLowStockNotification).not.toHaveBeenCalled()
    })
})
