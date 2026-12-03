import { Reminder } from '../../../domain/entities/reminder'
import { FirestoreConnector } from '../connectors/firestore-connector'
import { CollectionReference, Timestamp } from 'firebase-admin/firestore'
import { ReminderId, ReminderRepository } from '../../../domain/repositories/reminder/reminder-repository'
import { TaskSchedulerPort } from '../../../domain/gateway/scheduler/task-scheduler-port'

export class FirestoreReminderRepositoryAdapter implements ReminderRepository {
    private readonly collection: CollectionReference

    constructor(
        private readonly connector: FirestoreConnector,
        private readonly scheduler: TaskSchedulerPort
    ) {
        this.collection = this.connector.collection('reminders')
    }

    nextId(): string {
        return this.collection.doc().id
    }

    async saveBatch(reminders: Reminder[]): Promise<void> {
        if (reminders.length === 0) return

        const batch = this.connector.firestore.batch()

        reminders.forEach((reminder) => {
            const docRef = this.collection.doc(reminder.reminderId)

            batch.set(docRef, {
                sicknessName: reminder.sicknessName,
                userId: reminder.userId,
                medName: reminder.medName,
                medicationId: reminder.medicationId,
                unit: reminder.unit ?? 'pills',
                quantity: reminder.quantity,
                scheduledTime: Timestamp.fromDate(reminder.scheduledTime),
                status: reminder.status,
                createdAt: Timestamp.now(),
            })
        })

        await batch.commit()
    }

    async getById(id: string): Promise<Reminder | null> {
        const doc = await this.collection.doc(id).get()

        if (!doc.exists) {
            return null
        }

        const data = doc.data() as any
        if (!data) return null

        return {
            sicknessName: data.sicknessName,
            reminderId: doc.id,
            userId: data.userId,
            medName: data.medName,
            medicationId: data.medicationId,
            ...(data.unit ? { unit: data.unit } : {}),
            quantity: data.quantity,
            scheduledTime: (data.scheduledTime as unknown as Timestamp).toDate(),
            status: data.status,
        } as Reminder
    }

    async updateRemindersStatus(ids: string[], status: 'pending' | 'done' | 'failed'): Promise<void> {
        if (ids.length === 0) return
        const batch = this.connector.firestore.batch()
        ids.forEach((id) => {
            const docRef = this.collection.doc(id)
            batch.update(docRef, {
                status: status,
                updatedAt: Timestamp.now(),
            })
        })
        await batch.commit()
    }

    async updateReminderTime(id: string, newTime: Date): Promise<void> {
        const docRef = this.collection.doc(id)
        await docRef.update({
            scheduledTime: Timestamp.fromDate(newTime),
            updatedAt: Timestamp.now(),
        })
    }

    async delete(reminderIds: ReminderId[]): Promise<void> {
        if (reminderIds.length === 0) return

        // 1. Cancel Cloud Tasks
        // 1. Cancel Cloud Tasks
        // We need the scheduledTime to construct the task name.
        await Promise.allSettled(
            reminderIds.map(async (id) => {
                const doc = await this.collection.doc(id).get()
                if (doc.exists) {
                    const data = doc.data() as Reminder
                    if (data && data.scheduledTime) {
                        const scheduledTime = (data.scheduledTime as unknown as Timestamp).toDate()
                        await this.scheduler.cancelNotificationTask(id, scheduledTime)
                    }
                }
            })
        )

        // 2. Delete from Firestore in chunks of at most 500 writes
        const batchSize = 500
        for (let i = 0; i < reminderIds.length; i += batchSize) {
            const batch = this.connector.firestore.batch()
            const chunk = reminderIds.slice(i, i + batchSize)
            chunk.forEach((id) => {
                const docRef = this.collection.doc(id)
                batch.delete(docRef)
            })
            await batch.commit()
        }
    }

    async findPendingIdsByMedication(userId: string, medicationId: string): Promise<ReminderId[]> {
        const snapshot = await this.collection
            .where('userId', '==', userId)
            .where('medicationId', '==', medicationId)
            .where('status', '==', 'pending')
            .get()

        return snapshot.docs.map((doc) => doc.id)
    }
}
