import { FirestoreConnector } from '../connectors/firestore-connector'
import { CollectionReference, Timestamp } from 'firebase-admin/firestore'
import { UserRepository } from '../../../domain/repositories/user/user-repository'
import { UserRole } from '../../../domain/entities/assistant'

export class FirestoreUserRepositoryAdapter implements UserRepository {
    private readonly collection: CollectionReference

    constructor(private readonly connector: FirestoreConnector) {
        this.collection = this.connector.collection('users')
    }

    async saveFcmToken(userId: string, token: string): Promise<void> {
        await this.collection.doc(userId).set({
            fcmToken: token,
            userId: userId, // Ensure userId is present in the doc
            lastTokenUpdate: Timestamp.now(),
        }, { merge: true })
    }

    async getDeviceToken(userId: string): Promise<string | null> {
        const doc = await this.collection.doc(userId).get()

        if (!doc.exists) {
            return null
        }

        const data = doc.data()
        return data?.fcmToken || null
    }

    async saveUser(userId: string, name: string, email: string): Promise<void> {
        await this.collection.doc(userId).set({
            userId,
            displayName: name,
            email,
            lastUpdated: Timestamp.now(),
        }, { merge: true })
    }

    async getUserRole(userId: string): Promise<UserRole> {
        const doc = await this.collection.doc(userId).get()
        if (!doc.exists) {
            return 'normal'
        }
        const role = doc.data()?.role
        return role === 'super_user' ? 'super_user' : 'normal'
    }
}
