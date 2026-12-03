import { ScheduleExecution } from './schedule-execution'
import { TaskSchedulerPort } from '../../../domain/gateway/scheduler/task-scheduler-port'
import { Reminder } from '../../../domain/entities/reminder'

describe('ScheduleExecution Use Case', () => {
    let mockScheduler: jest.Mocked<TaskSchedulerPort>
    let useCase: ScheduleExecution

    beforeEach(() => {
        mockScheduler = {
            scheduleNotificationTask: jest.fn().mockResolvedValue('task-name-123'),
            cancelNotificationTask: jest.fn().mockResolvedValue(undefined),
        }

        useCase = new ScheduleExecution(mockScheduler)
    })

    it('should call the scheduler with correctly mapped data from a future reminder', async () => {
        // Arrange
        const futureDate = new Date(Date.now() + 60_000)
        const mockReminder: Reminder = {
            sicknessName: 'sickness',
            reminderId: 'rem-abc',
            userId: 'user-123',
            medName: 'Doliprane',
            medicationId: 'med-123',
            quantity: 2, // Number input
            scheduledTime: futureDate,
            status: 'pending',
        }

        // Act
        await useCase.execute(mockReminder)

        // Assert
        expect(mockScheduler.scheduleNotificationTask).toHaveBeenCalledWith(
            'rem-abc',
            mockReminder.scheduledTime,
            {
                userId: 'user-123',
                medName: 'Doliprane',
                medicationId: 'med-123',
                quantity: '2', // Verify it was converted to a string
                reminderId: 'rem-abc',
            }
        )
        expect(mockScheduler.scheduleNotificationTask).toHaveBeenCalledTimes(1)
    })

    it('should skip scheduling when scheduledTime is in the past or present', async () => {
        const pastReminder: Reminder = {
            sicknessName: 'sickness',
            reminderId: 'rem-past',
            userId: 'user-123',
            medName: 'Doliprane',
            medicationId: 'med-123',
            quantity: 1,
            scheduledTime: new Date(Date.now() - 60_000),
            status: 'pending',
        }

        await useCase.execute(pastReminder)

        expect(mockScheduler.scheduleNotificationTask).not.toHaveBeenCalled()
    })

    it('should propagate errors if the scheduler fails', async () => {
        // Arrange
        mockScheduler.scheduleNotificationTask.mockRejectedValue(new Error('GCP Queue Error'))

        const mockReminder: Reminder = {
            sicknessName: 'sickness',
            reminderId: 'rem-abc',
            userId: 'user-123',
            medName: 'Doliprane',
            medicationId: 'med-123',
            quantity: 1,
            scheduledTime: new Date(Date.now() + 60_000),
            status: 'pending',
        }

        // Act & Assert
        await expect(useCase.execute(mockReminder))
            .rejects
            .toThrow('GCP Queue Error')
    })
})
