import { Reminder, ReminderStatus } from '../../entities/reminder'

export type ReminderId = Reminder['reminderId']

export interface ReminderRepository {
    saveBatch(reminders: Reminder[]): Promise<void>

    getById(id: string): Promise<Reminder | null>

    updateRemindersStatus(id: string[], status: ReminderStatus): Promise<void>

    updateReminderTime(id: string, newTime: Date): Promise<void>

    nextId(): string

    delete(reminderIds: ReminderId[]): Promise<void>

    findPendingIdsByMedication(userId: string, medicationId: string): Promise<ReminderId[]>
}
