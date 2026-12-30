import { ReminderStatus } from '../../../../domain/entities/reminder'
import { MedicationUnit } from '../../../../domain/entities/medication'

export interface LowStockInfo {
    medicationName: string
    remainingQuantity: number
    unit: MedicationUnit
}

export interface UpdateRemindersStatusUseCase {
    execute(ids: string[], status: ReminderStatus, isAppActive?: boolean, userId?: string): Promise<LowStockInfo[]>
}
