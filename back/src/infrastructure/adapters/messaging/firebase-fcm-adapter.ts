import { getMessaging } from 'firebase-admin/messaging'
import { NotificationGateway } from '../../../domain/gateway/scheduler/notification-gateway'
import { MedicationUnit } from '../../../domain/entities/medication'

export class FirebaseFcmAdapter implements NotificationGateway {
    async sendMedicationReminder(token: string, medName: string, medicationId: string, quantity: string, reminderId: string): Promise<void> {
        await getMessaging().send({
            token,
            data: {
                type: 'reminder',
                medName: medName,
                medicationId: medicationId,
                quantity: quantity,
                reminderId: reminderId,
            },
            android: {
                priority: 'high',
                notification: {
                    channelId: 'medication_reminders',
                    sound: 'default',
                    priority: 'max',
                    visibility: 'public',
                },
            },
            webpush: {
                headers: {
                    Urgency: 'high',
                },
            },
        })
    }

    async sendLowStockNotification(token: string, medName: string, quantity: number, unit: MedicationUnit = 'pills'): Promise<void> {
        await getMessaging().send({
            token,
            data: {
                type: 'low_stock',
                medName: medName,
                quantity: String(quantity),
                unit,
            },
            android: {
                priority: 'high',
            },
        })
    }
}
