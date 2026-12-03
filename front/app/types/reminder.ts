import type { Medication, MedicationUnit } from '~/types/medication'

export interface Dose {
    time: string
    quantity: number
    unit?: MedicationUnit
}

export interface CreateReminderRequest {
    sicknessName: string
    medication: Medication
    startDate: Date
    endDate: Date
    doses: Dose[]
    timezone: string
}

export type ReminderStatus = 'pending' | 'done' | 'failed'

export interface Reminder {
    sicknessName: string
    reminderId: string
    userId: string
    medName: string
    medicationId: string
    unit?: MedicationUnit
    quantity: string | number
    scheduledTime: Date
    status: ReminderStatus
}

export interface MedicationInfo {
    name: string
    medicationId?: string
    unit?: MedicationUnit
    doses: Dose[]
}

export interface ReminderGroup {
    sicknessName: string
    medNames: string[]
    medications: MedicationInfo[]
    startDate: Date
    endDate: Date
    ids: string[]
    status: 'pending' | 'done' | 'failed'
    fullObject: Reminder
    doses: Dose[]
}
