import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { FirestoreMedicationRepositoryAdapter } from '../../../adapters/persistence/firestore-medication-repository-adapter'
import { FirestoreReminderRepositoryAdapter } from '../../../adapters/reminder/FirestoreReminderRepositoryAdapter'
import { Medication } from '../../../../domain/entities/medication'
import { $firebaseConnector } from '../../../config/firebase'
import { createSchedulerAdapter } from '../../../config/scheduler'
import { DeleteMedication } from '../../../../application/usecases/medication/delete-medication/delete-medication'

export const deleteMedication = onCall({ region: 'europe-west3', enforceAppCheck: true }, async ({ data, auth }) => {
    if (!auth) {
        throw new HttpsError(
            'unauthenticated',
            'The function delete medication must be called while authenticated.'
        )
    }
    const medicationRepo = new FirestoreMedicationRepositoryAdapter($firebaseConnector)
    const scheduler = createSchedulerAdapter()
    const reminderRepo = new FirestoreReminderRepositoryAdapter($firebaseConnector, scheduler)
    const deleteMedicationUseCase = new DeleteMedication(medicationRepo, reminderRepo)

    const medication = data.medication as Medication
    try {
        await deleteMedicationUseCase.execute(medication, auth)
        return { success: true }
    } catch (error) {
        if (error instanceof HttpsError) throw error
        // Here you handle mapping domain errors to HttpsErrors
        throw new HttpsError('internal', 'Could not delete medication')
    }
})
