import { defineStore } from 'pinia'
import type { MedicationUnit } from '~/types/medication'
import { computed } from 'vue'
import { httpsCallable } from 'firebase/functions'
import { collection, query, where, orderBy } from 'firebase/firestore'
import { useCollection, useCurrentUser } from 'vuefire'
import type { CreateReminderRequest, Reminder, ReminderGroup, ReminderStatus } from '~/types/reminder'
import { logEvent } from '@firebase/analytics'

const ensureDate = (dateValue: unknown): Date => {
    if (!dateValue) return new Date(0)
    if (typeof (dateValue as { toDate?: () => Date }).toDate === 'function') {
        return (dateValue as { toDate: () => Date }).toDate()
    }
    if (dateValue instanceof Date) return dateValue
    if (typeof (dateValue as { seconds?: number }).seconds === 'number') {
        return new Date((dateValue as { seconds: number }).seconds * 1000)
    }
    const date = new Date(dateValue as string | number)
    return Number.isNaN(date.getTime()) ? new Date(0) : date
}

export const useReminderStore = defineStore('reminder', () => {
    const { $functions, $analytics } = useNuxtApp()
    const firestore = useFirestore()
    const user = useCurrentUser()

    const collectionData = useCollection(() =>
        user.value
            ? query(
                collection(firestore, 'reminders'),
                where('userId', '==', user.value.uid),
                orderBy('scheduledTime', 'desc')
            )
            : null
    )

    const isLoading = computed(() =>
        user.value === undefined || collectionData.pending.value
    )
    const error = collectionData.error

    const reminders = computed(() => {
        const docs = collectionData.data?.value ?? collectionData.value ?? []
        return docs.map((doc: any) => ({
            ...doc,
            reminderId: doc.id,
            scheduledTime: ensureDate(doc.scheduledTime),
        })) as Reminder[]
    })

    const createSchedule = async (payload: CreateReminderRequest) => {
        const callCreateSchedule = httpsCallable<CreateReminderRequest, {
            success: boolean
        }>($functions, 'createReminder')
        const result = await callCreateSchedule(payload)

        // Analytics for creating a schedule
        if ($analytics) {
            logEvent($analytics, 'create_schedule', {
                sickness_name: payload.sicknessName,
                medication_name: payload.medication.name,
                start_date: payload.startDate,
                end_date: payload.endDate,
                dose_count: payload.doses.length,
            })
        }

        return result.data
    }

    const deleteReminders = async (reminderGroup: ReminderGroup) => {
        const ids = reminderGroup.ids
        const remove = httpsCallable($functions, 'deleteReminders')
        await remove(ids)
        if ($analytics) {
            ids.forEach((id) => {
                logEvent($analytics, 'delete_reminder', {
                    sickness_name: reminderGroup.sicknessName,
                    reminder_id: id,
                })
            })
        }
    }

    const updateRemindersStatus = async (ids: string[], status: ReminderStatus) => {
        const callUpdate = httpsCallable<any, {
            success: boolean,
            lowStockItems?: { medicationName: string, remainingQuantity: number, unit?: MedicationUnit }[]
        }>($functions, 'updateRemindersStatus')
        const result = await callUpdate({ ids, status, isAppActive: true })

        if ($analytics) {
            logEvent($analytics, 'update_reminder_status', {
                status,
                count: ids.length
            })
        }

        return result.data
    }

    const updateReminder = async (payload: any) => {
        const callUpdate = httpsCallable($functions, 'updateReminder')
        const result = await callUpdate(payload)

        if ($analytics) {
            logEvent($analytics, 'update_reminder', {
                old_sickness_name: payload.oldSicknessName,
                new_sickness_name: payload.newSicknessName,
                med_count: payload.medications.length
            })
        }

        return result.data
    }

    const updateReminderTime = async (id: string, newTime: Date) => {
        const callUpdate = httpsCallable($functions, 'updateReminderTime')
        await callUpdate({ id, newTime: newTime.toISOString() })

        if ($analytics) {
            logEvent($analytics, 'update_reminder_time', {
                reminder_id: id,
                new_time: newTime.toISOString()
            })
        }
    }

    const postponeReminderBy1h = async (id: string) => {
        const reminder = reminders.value.find(r => r.reminderId === id)
        if (!reminder) return

        const newTime = new Date(reminder.scheduledTime.getTime() + 60 * 60 * 1000)
        await updateReminderTime(id, newTime)
    }

    return {
        reminders, // This is now a computed reactive array
        isLoading,
        error,
        createSchedule,
        deleteReminders,
        updateRemindersStatus,
        updateReminder,
        updateReminderTime,
        postponeReminderBy1h
    }
})
