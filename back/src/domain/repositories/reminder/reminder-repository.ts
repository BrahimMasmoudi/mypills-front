import { Reminder, ReminderStatus } from '../../entities/reminder'

export type ReminderId = Reminder['reminderId']

export interface ReminderRepository {
    saveBatch(reminders: Reminder[]): Promise<void>

    getById(id: string): Promise<Reminder | null>

    listByUserId(userId: string): Promise<Reminder[]>

    updateRemindersStatus(id: string[], status: ReminderStatus, userId?: string): Promise<void>

    updateReminderTime(id: string, newTime: Date, userId?: string): Promise<void>

    nextId(): string

    delete(reminderIds: ReminderId[], userId?: string): Promise<void>

    findPendingIdsByMedication(userId: string, medicationId: string): Promise<ReminderId[]>
}
