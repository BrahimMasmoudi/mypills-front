import { MigrateOptions } from 'fireway'
import { BigBatch } from '@qualdesk/firestore-big-batch'
import { Timestamp } from 'firebase-admin/firestore'

export const description = 'Backfill unified MedicationStatus ("valid" | "expired") on medications without removing legacy expired field'

export async function migrate({ firestore }: MigrateOptions) {
    const collection = firestore.collection('medications')
    const snapshot = await collection.get()

    if (snapshot.empty) {
        console.log('No medications found. Migration v10 complete.')
        return
    }

    const batch = new BigBatch({ firestore })
    let count = 0
    const now = Timestamp.now()

    snapshot.docs.forEach((doc) => {
        const data = doc.data() as { status?: string, expired?: boolean }
        if (!data.status) {
            batch.update(doc.ref, {
                status: data.expired ? 'expired' : 'valid',
                updatedAt: now,
            })
            count++
        }
    })

    if (count > 0) {
        await batch.commit()
        console.log(`Backfilled status on ${count} medication(s). Migration v10 complete.`)
    } else {
        console.log('All medications already have status. Migration v10 complete.')
    }
}
