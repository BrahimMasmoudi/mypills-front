import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { DocumentReference, Timestamp, getFirestore } from 'firebase-admin/firestore'

const CYPRESS_TEST_UID = 'test-user-123'
const CYPRESS_TEST_EMAIL = 'test.test@test.com'

const DEFAULT_DEV_USER = {
    uid: 'local-dev-user',
    email: 'dev@mypills.local',
    displayName: 'Local Dev User',
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost'])

const isLoopbackEmulatorHost = (rawValue: string | undefined): boolean => {
    if (!rawValue) return false
    const trimmed = rawValue.trim()
    const colonIdx = trimmed.lastIndexOf(':')
    if (colonIdx <= 0) return false
    const host = trimmed.slice(0, colonIdx)
    const port = Number(trimmed.slice(colonIdx + 1))
    return LOOPBACK_HOSTS.has(host) && Number.isInteger(port) && port > 0 && port <= 65535
}

const assertEmulatorEnv = (): void => {
    const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST
    const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST

    if (!isLoopbackEmulatorHost(firestoreHost) || !isLoopbackEmulatorHost(authHost)) {
        console.error(
            'Refusing to run seed-emulator outside loopback Firebase Emulators. ' +
            'Both FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST must be set to 127.0.0.1 or localhost.'
        )
        process.exit(1)
    }
}

const seedIfMissing = async (docRef: DocumentReference, data: Record<string, unknown>): Promise<boolean> => {
    const snap = await docRef.get()
    if (snap.exists) {
        return false
    }
    await docRef.set(data)
    return true
}

const main = async (): Promise<void> => {
    assertEmulatorEnv()

    const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'my-pills-staging-460b5'
    if (getApps().length === 0) {
        initializeApp({ projectId })
    }

    const auth = getAuth()
    const db = getFirestore()

    const targetUsers: { uid: string, email: string, displayName: string }[] = []
    let pageToken: string | undefined

    do {
        const listed = await auth.listUsers(1000, pageToken)
        for (const user of listed.users) {
            if (user.uid === CYPRESS_TEST_UID || user.email === CYPRESS_TEST_EMAIL) {
                continue
            }
            const email = user.email || `${user.uid}@local.mypills.test`
            const displayName = user.displayName || email.split('@')[0] || DEFAULT_DEV_USER.displayName
            targetUsers.push({ uid: user.uid, email, displayName })
        }
        pageToken = listed.pageToken
    } while (pageToken)

    if (targetUsers.length === 0) {
        try {
            await auth.createUser({
                uid: DEFAULT_DEV_USER.uid,
                email: DEFAULT_DEV_USER.email,
                emailVerified: true,
                displayName: DEFAULT_DEV_USER.displayName,
            })
        } catch (err: any) {
            if (err?.code !== 'auth/uid-already-exists' && err?.code !== 'auth/email-already-exists') {
                throw err
            }
        }
        targetUsers.push(DEFAULT_DEV_USER)
    }

    const nowMs = Date.now()
    const dayMs = 86_400_000
    const plus180Days = Timestamp.fromMillis(nowMs + 180 * dayMs)
    const plus90Days = Timestamp.fromMillis(nowMs + 90 * dayMs)
    const minus60Days = Timestamp.fromMillis(nowMs - 60 * dayMs)
    const plus1Day = Timestamp.fromMillis(nowMs + dayMs)
    const plus2Days = Timestamp.fromMillis(nowMs + 2 * dayMs)
    const minus1Day = Timestamp.fromMillis(nowMs - dayMs)
    const nowTs = Timestamp.fromMillis(nowMs)

    let createdCount = 0

    for (const user of targetUsers) {
        const profileCreated = await seedIfMissing(db.collection('users').doc(user.uid), {
            uid: user.uid,
            userId: user.uid,
            displayName: user.displayName,
            email: user.email,
            role: 'normal',
            lastUpdated: nowTs,
        })
        if (profileCreated) createdCount++

        const dolipraneId = `seed-med-doliprane-${user.uid}`
        const amoxId = `seed-med-amox-${user.uid}`
        const spasfonId = `seed-med-expired-${user.uid}`

        const medications: Record<string, unknown>[] = [
            {
                medicationId: dolipraneId,
                uid: user.uid,
                email: user.email,
                bareCode: '3400935955838',
                name: 'DOLIPRANE 1000 mg, comprimé',
                expiryDate: plus180Days,
                status: 'valid',
                quantity: 8,
                unitsPerBox: 8,
                numberOfBoxes: 1,
                image: '',
                details: {
                    form: 'comprimé',
                    administrationRoutes: ['orale'],
                    authStatus: 'Autorisation active',
                    procedureType: 'Procédure nationale',
                    marketingStatus: 'Commercialisée',
                    approvalDate: '09/07/2002',
                    company: 'OPELLA HEALTHCARE FRANCE',
                    enhancedSurveillance: false,
                    ingredients: [
                        { substance: 'PARACETAMOL', dosage: '1000 mg', reference: '1 comprimé' },
                    ],
                    presentations: [
                        {
                            label: 'plaquette(s) thermoformée(s) PVC aluminium de 8 comprimé(s)',
                            barcode13: 3400935955838,
                            refundRate: '65 %',
                            price: null,
                        },
                    ],
                    quantity: 8,
                },
                createdAt: Timestamp.fromMillis(nowMs - 3_000),
                updatedAt: nowTs,
            },
            {
                medicationId: amoxId,
                uid: user.uid,
                email: user.email,
                bareCode: '3400936402195',
                name: 'AMOXICILLINE 500 mg, gélule',
                expiryDate: plus90Days,
                status: 'valid',
                quantity: 12,
                unitsPerBox: 12,
                numberOfBoxes: 1,
                image: '',
                details: {
                    form: 'gélule',
                    administrationRoutes: ['orale'],
                    authStatus: 'Autorisation active',
                    procedureType: 'Procédure nationale',
                    marketingStatus: 'Commercialisée',
                    approvalDate: '14/03/2005',
                    company: 'BIOGARAN',
                    enhancedSurveillance: false,
                    ingredients: [
                        { substance: 'AMOXICILLINE', dosage: '500 mg', reference: '1 gélule' },
                    ],
                    presentations: [
                        {
                            label: 'plaquette(s) de 12 gélule(s)',
                            barcode13: 3400936402195,
                            refundRate: '65 %',
                            price: 4.35,
                        },
                    ],
                    quantity: 12,
                },
                createdAt: Timestamp.fromMillis(nowMs - 2_000),
                updatedAt: nowTs,
            },
            {
                medicationId: spasfonId,
                uid: user.uid,
                email: user.email,
                bareCode: '3400934913154',
                name: 'SPASFON 80 mg, comprimé enrobé',
                expiryDate: minus60Days,
                status: 'expired',
                quantity: 10,
                unitsPerBox: 30,
                numberOfBoxes: 1,
                image: '',
                details: {
                    form: 'comprimé enrobé',
                    administrationRoutes: ['orale'],
                    authStatus: 'Autorisation active',
                    procedureType: 'Procédure nationale',
                    marketingStatus: 'Commercialisée',
                    approvalDate: '01/02/1998',
                    company: 'TEVA SANTE',
                    enhancedSurveillance: false,
                    ingredients: [
                        { substance: 'PHLOROGLUCINOL', dosage: '80 mg', reference: '1 comprimé' },
                    ],
                    presentations: [
                        {
                            label: 'boîte de 30 comprimé(s)',
                            barcode13: 3400934913154,
                            refundRate: '15 %',
                            price: 2.18,
                        },
                    ],
                    quantity: 30,
                },
                createdAt: Timestamp.fromMillis(nowMs - 1_000),
                updatedAt: nowTs,
            },
        ]

        for (const med of medications) {
            const created = await seedIfMissing(
                db.collection('medications').doc(String(med.medicationId)),
                med
            )
            if (created) createdCount++
        }

        const reminders: Record<string, unknown>[] = [
            {
                reminderId: `seed-rem-pending-1-${user.uid}`,
                userId: user.uid,
                medName: 'DOLIPRANE 1000 mg, comprimé',
                medicationId: dolipraneId,
                sicknessName: 'Migraine',
                quantity: 1,
                scheduledTime: plus1Day,
                status: 'pending',
                createdAt: nowTs,
            },
            {
                reminderId: `seed-rem-pending-2-${user.uid}`,
                userId: user.uid,
                medName: 'AMOXICILLINE 500 mg, gélule',
                medicationId: amoxId,
                sicknessName: 'Angine',
                quantity: 1,
                scheduledTime: plus2Days,
                status: 'pending',
                createdAt: nowTs,
            },
            {
                reminderId: `seed-rem-done-1-${user.uid}`,
                userId: user.uid,
                medName: 'DOLIPRANE 1000 mg, comprimé',
                medicationId: dolipraneId,
                sicknessName: 'Fièvre',
                quantity: 1,
                scheduledTime: minus1Day,
                status: 'done',
                createdAt: nowTs,
            },
        ]

        for (const rem of reminders) {
            const created = await seedIfMissing(
                db.collection('reminders').doc(String(rem.reminderId)),
                rem
            )
            if (created) createdCount++
        }
    }

    console.log(
        `Seeded Firebase Emulators (${projectId}) for ${targetUsers.length} non-E2E user(s); created ${createdCount} missing document(s).`
    )
}

main().catch((err) => {
    console.error('Emulator seed failed:', err)
    process.exit(1)
})
