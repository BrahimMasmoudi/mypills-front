import { MedicationRepository } from '../../../../domain/repositories/medication/medication-repository'
import { ReminderRepository } from '../../../../domain/repositories/reminder/reminder-repository'
import { Medication } from '../../../../domain/entities/medication'
import { DeleteMedicationUseCase } from '../../../ports/input/medication/delete-medication-use-case'
import { AuthData } from 'firebase-functions/v2/tasks'

export class DeleteMedication implements DeleteMedicationUseCase {
    constructor(
        private medicationRepo: MedicationRepository,
        private reminderRepo: ReminderRepository
    ) {
    }

    async execute(medication: Medication, auth: AuthData): Promise<void> {
        const existing = await this.medicationRepo.get(medication.medicationId, auth)
        if (existing?.status === 'disabled') {
            return
        }

        if (existing) {
            const pendingIds = await this.reminderRepo.findPendingIdsByMedication(auth.uid, medication.medicationId)
            if (pendingIds.length > 0) {
                await this.reminderRepo.delete(pendingIds)
            }
        }

        await this.medicationRepo.delete(medication, auth)
    }
}
