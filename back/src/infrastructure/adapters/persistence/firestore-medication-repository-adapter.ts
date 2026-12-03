import { MedicationRepository } from '../../../domain/repositories/medication/medication-repository'
import { Medication } from '../../../domain/entities/medication'
import { FirestoreConnector } from '../connectors/firestore-connector'
import { FieldValue, CollectionReference } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { GetMedicationDetailsResponse } from '../../../types/medicationApi'
import { AuthData } from 'firebase-functions/v2/tasks'
import { parseMedicationPresentation } from '../../../utils/mapper'

export class FirestoreMedicationRepositoryAdapter implements MedicationRepository {
    private readonly collection: CollectionReference
    private readonly tunisianMedicationCollection: CollectionReference

    constructor(private readonly connector: FirestoreConnector) {
        this.collection = this.connector.collection('medications')
        this.tunisianMedicationCollection = this.connector.collection('tunisian_meds')
    }

    private async getSecureDocRef(medicationId: string, auth: AuthData, rejectDisabled = true) {
        const docRef = this.collection.doc(medicationId)
        const doc = await docRef.get()

        if (!doc.exists) {
            throw new HttpsError('not-found', 'Medication not found.')
        }

        const data = doc.data()
        if (data?.uid !== auth.uid) {
            throw new HttpsError('permission-denied', 'You do not own this medication.')
        }

        if (rejectDisabled && data?.status === 'disabled') {
            throw new HttpsError('failed-precondition', 'Cannot modify a deleted medication.')
        }

        return docRef
    }

    async create(medication: Medication, auth: AuthData): Promise<void> {
        const status = medication.status ?? ((medication as { expired?: boolean }).expired ? 'expired' : 'valid')
        await this.collection.doc(medication.medicationId).set({
            ...medication,
            status,
            uid: auth.uid,
            createdAt: new Date(),
            updatedAt: new Date(),
        }, { merge: false })
    }

    async get(medicationId: string, auth: AuthData): Promise<Medication | null> {
        const docRef = this.collection.doc(medicationId)
        const doc = await docRef.get()

        if (!doc.exists) {
            return null
        }

        const data = doc.data() as Medication
        if (data.uid !== auth.uid) {
            return null
        }

        return data
    }

    async increment(medication: Medication, auth: AuthData, amount = 1): Promise<void> {
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new HttpsError('invalid-argument', 'Increment amount must be a positive finite number.')
        }
        const docRef = await this.getSecureDocRef(medication.medicationId, auth)
        await docRef.update({
            quantity: FieldValue.increment(amount),
            updatedAt: new Date(),
        })
    }

    async decrement(
        medication: Medication,
        auth: AuthData,
        amount = 1
    ): Promise<{ previousQuantity: number, newQuantity: number }> {
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new HttpsError('invalid-argument', 'Decrement amount must be a positive finite number.')
        }
        const docRef = this.collection.doc(medication.medicationId)
        return await this.connector.firestore.runTransaction(async (transaction) => {
            const doc = await transaction.get(docRef)
            if (!doc.exists) {
                throw new HttpsError('not-found', 'Medication not found.')
            }
            const data = doc.data() as Medication
            if (data.uid !== auth.uid) {
                throw new HttpsError('permission-denied', 'You do not own this medication.')
            }
            if (data.status === 'disabled') {
                throw new HttpsError('failed-precondition', 'Cannot modify a deleted medication.')
            }

            const previousQuantity = Number(data.quantity) || 0
            const newQuantity = Math.max(0, previousQuantity - amount)
            transaction.update(docRef, {
                quantity: newQuantity,
                updatedAt: new Date(),
            })
            return { previousQuantity, newQuantity }
        })
    }

    async delete(medication: Medication, auth: AuthData): Promise<void> {
        const docRef = await this.getSecureDocRef(medication.medicationId, auth, false)
        const now = new Date()
        await docRef.update({
            status: 'disabled',
            deletedAt: now,
            updatedAt: now,
        })
    }

    async update<K extends keyof Medication>(
        medication: Medication,
        auth: AuthData,
        key: K,
        value: Medication[K]
    ): Promise<void> {
        const docRef = await this.getSecureDocRef(medication.medicationId, auth)
        await docRef.update({
            [key]: value,
            updatedAt: new Date(),
        })
    }

    async setExpiredStatus(medicationIds: Medication['medicationId'][], auth: AuthData): Promise<{ updated: number }> {
        try {
            if (!medicationIds || medicationIds.length === 0) {
                return { updated: 0 }
            }

            const batchSize = 500
            let totalUpdated = 0

            for (let i = 0; i < medicationIds.length; i += batchSize) {
                const batch = this.connector.firestore.batch()
                const batchIds = medicationIds.slice(i, i + batchSize)

                const snapshot = await this.collection
                    .where('uid', '==', auth.uid)
                    .where('medicationId', 'in', batchIds)
                    .get()

                if (snapshot.empty) continue

                let batchUpdated = 0
                snapshot.docs.forEach((doc) => {
                    const data = typeof doc.data === 'function' ? (doc.data() as Partial<Medication> | undefined) : undefined
                    if (data && data.status !== 'valid') {
                        return
                    }
                    batch.update(doc.ref, { status: 'expired', updatedAt: new Date() })
                    batchUpdated++
                })

                if (batchUpdated > 0) {
                    await batch.commit()
                    totalUpdated += batchUpdated
                }
            }
            return { updated: totalUpdated }
        } catch (error) {
            console.error('Error updating expired status:', error)
            throw new HttpsError('internal', 'Batch update failed')
        }
    }

    async list(auth: AuthData): Promise<Medication[]> {
        const snapshot = await this.collection
            .where('uid', '==', auth.uid)
            .where('status', 'in', ['valid', 'expired'])
            .get()

        return snapshot.docs.map((doc) => doc.data() as Medication)
    }

    async fetchTunisianMedications(query: string): Promise<(GetMedicationDetailsResponse & { id: string })[]> {
        const snapshot = await this.tunisianMedicationCollection
            .where('name', '>=', query)
            .where('name', '<=', query + '\uf8ff')
            .limit(30)
            .get()

        return snapshot.docs.map((doc) => {
            const data = doc.data() as GetMedicationDetailsResponse
            const details = data.details
            if (details && !details.unit) {
                const parsed = parseMedicationPresentation(details.presentations?.[0]?.label, details.form)
                return {
                    id: doc.id,
                    ...data,
                    details: {
                        ...details,
                        unit: parsed.unit,
                        quantity: parsed.quantity > 1 ? parsed.quantity : (details.quantity || parsed.quantity),
                    },
                }
            }

            return {
                id: doc.id,
                ...data,
            }
        })
    }
}
