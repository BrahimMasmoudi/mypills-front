import { ReminderRepository } from '../../../domain/repositories/reminder/reminder-repository'
import { LowStockInfo, UpdateRemindersStatusUseCase } from '../../ports/input/reminder/update-reminders-status-use-case'
import { TaskSchedulerPort } from '../../../domain/gateway/scheduler/task-scheduler-port'
import { ReminderStatus } from '../../../domain/entities/reminder'
import { MedicationRepository } from '../../../domain/repositories/medication/medication-repository'
import { MedicationUnit } from '../../../domain/entities/medication'
import { UserRepository } from '../../../domain/repositories/user/user-repository'
import { NotificationGateway } from '../../../domain/gateway/scheduler/notification-gateway'

export class UpdateRemindersStatus implements UpdateRemindersStatusUseCase {
    constructor(
        private reminderRepo: ReminderRepository,
        private taskScheduler: TaskSchedulerPort,
        private medicationRepo: MedicationRepository,
        private userRepo: UserRepository,
        private notificationGateway: NotificationGateway
    ) {
    }

    async execute(ids: string[], status: ReminderStatus, isAppActive = false, userId?: string): Promise<LowStockInfo[]> {
        if (userId !== undefined) {
            await this.reminderRepo.updateRemindersStatus(ids, status, userId)
        } else {
            await this.reminderRepo.updateRemindersStatus(ids, status)
        }

        const lowStockItems: LowStockInfo[] = []

        if (status === 'done') {
            await Promise.all(ids.map(async (id) => {
                const reminder = await this.reminderRepo.getById(id)
                if (!reminder) return

                // Cancel scheduled task
                try {
                    await this.taskScheduler.cancelNotificationTask(id, reminder.scheduledTime)
                } catch (error) {
                    console.warn(`Failed to cancel notification task for reminder ${id}:`, error)
                }

                // Decrement inventory
                if (reminder.medicationId) {
                    const auth = { uid: reminder.userId, token: {} } as any
                    const medication = await this.medicationRepo.get(reminder.medicationId, auth)

                    if (medication) {
                        const quantityToDecrement = Number(reminder.quantity) || 1
                        const { previousQuantity, newQuantity } = await this.medicationRepo.decrement(
                            medication,
                            auth,
                            quantityToDecrement
                        )
                        const unit: MedicationUnit = medication.unit ?? 'pills'
                        const threshold = unit === 'ml' ?
                            Math.max(15, quantityToDecrement * 2, Math.round((medication.unitsPerBox || 100) * 0.15)) :
                            3

                        // Emit alert only on downward crossing of the unit-aware threshold
                        if (previousQuantity > threshold && newQuantity <= threshold) {
                            lowStockItems.push({
                                medicationName: medication.name,
                                remainingQuantity: newQuantity,
                                unit,
                            })

                            // Only send push notification if NOT in app
                            if (!isAppActive) {
                                const token = await this.userRepo.getDeviceToken(reminder.userId)
                                if (token) {
                                    await this.notificationGateway.sendLowStockNotification(token, medication.name, newQuantity, unit)
                                }
                            }
                        }
                    }
                }
            }))
        }

        return lowStockItems
    }
}
