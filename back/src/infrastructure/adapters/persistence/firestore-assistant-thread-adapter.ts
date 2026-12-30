import { Timestamp } from 'firebase-admin/firestore'
import { FirestoreConnector } from '../connectors/firestore-connector'
import { AssistantThreadRepository } from '../../../domain/repositories/assistant/assistant-thread-repository'
import {
    ActionPreviewStatus,
    AssistantActionPreview,
    AssistantMessage,
} from '../../../domain/entities/assistant'

const DEFAULT_THREAD_ID = 'default'

export class FirestoreAssistantThreadAdapter implements AssistantThreadRepository {
    constructor(private readonly connector: FirestoreConnector) {}

    private threadRef(uid: string) {
        return this.connector.collection('users').doc(uid).collection('assistantThreads').doc(DEFAULT_THREAD_ID)
    }

    private messagesCollection(uid: string) {
        return this.threadRef(uid).collection('messages')
    }

    async acquireLock(uid: string, ttlMs: number): Promise<boolean> {
        const ref = this.threadRef(uid)
        const now = Date.now()

        return await this.connector.firestore.runTransaction(async (tx) => {
            const snap = await tx.get(ref)
            const data = snap.data()
            const inFlightUntil = typeof data?.inFlightUntil === 'number' ? data.inFlightUntil : 0

            if (inFlightUntil > now) {
                return false
            }

            tx.set(ref, {
                inFlightUntil: now + ttlMs,
                updatedAt: Timestamp.now(),
            }, { merge: true })

            return true
        })
    }

    async releaseLock(uid: string): Promise<void> {
        await this.threadRef(uid).set({
            inFlightUntil: 0,
            updatedAt: Timestamp.now(),
        }, { merge: true })
    }

    async loadSlidingWindow(uid: string, maxMessages: number, maxChars: number): Promise<AssistantMessage[]> {
        const snapshot = await this.messagesCollection(uid)
            .orderBy('createdAt', 'desc')
            .limit(maxMessages)
            .get()

        const messages: AssistantMessage[] = []
        let charBudget = 0

        for (const doc of snapshot.docs) {
            const data = doc.data() as any
            const text = typeof data.text === 'string' ? data.text : ''
            if (messages.length > 0 && charBudget + text.length > maxChars) {
                break
            }
            charBudget += text.length
            messages.push({
                id: doc.id,
                role: data.role === 'assistant' ? 'assistant' : 'user',
                text,
                locale: data.locale === 'fr' ? 'fr' : 'en',
                schemaVersion: 1,
                createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date(),
                actionPreview: data.actionPreview as AssistantActionPreview | undefined,
                errorCode: data.errorCode,
            })
        }

        return messages.reverse()
    }

    async saveTurnMessages(
        uid: string,
        userMessage: Omit<AssistantMessage, 'id'>,
        assistantMessage: Omit<AssistantMessage, 'id'>
    ): Promise<{ userMessageId: string, assistantMessageId: string }> {
        const col = this.messagesCollection(uid)
        const userRef = col.doc()
        const assistantRef = col.doc()

        const batch = this.connector.firestore.batch()
        batch.set(userRef, {
            ...userMessage,
            createdAt: Timestamp.fromDate(userMessage.createdAt),
        })
        batch.set(assistantRef, {
            ...assistantMessage,
            createdAt: Timestamp.fromDate(assistantMessage.createdAt),
        })

        await batch.commit()
        return {
            userMessageId: userRef.id,
            assistantMessageId: assistantRef.id,
        }
    }

    async getMessageActionPreview(uid: string, messageId: string): Promise<AssistantActionPreview | null> {
        const doc = await this.messagesCollection(uid).doc(messageId).get()
        if (!doc.exists) return null
        const data = doc.data() as any
        return (data?.actionPreview as AssistantActionPreview) ?? null
    }

    async transitionActionStatus(
        uid: string,
        messageId: string,
        expectedStatuses: ActionPreviewStatus[],
        nextStatus: ActionPreviewStatus,
        result?: Record<string, unknown>
    ): Promise<{
        transitioned: boolean
        previousStatus?: ActionPreviewStatus
        actionPreview?: AssistantActionPreview
    }> {
        const ref = this.messagesCollection(uid).doc(messageId)

        return await this.connector.firestore.runTransaction(async (tx) => {
            const doc = await tx.get(ref)
            if (!doc.exists) {
                return { transitioned: false }
            }

            const data = doc.data() as any
            const preview = data?.actionPreview as AssistantActionPreview | undefined
            if (!preview) {
                return { transitioned: false }
            }

            if (!expectedStatuses.includes(preview.status)) {
                return {
                    transitioned: false,
                    previousStatus: preview.status,
                    actionPreview: preview,
                }
            }

            const updatedPreview: AssistantActionPreview = {
                ...preview,
                status: nextStatus,
                ...(result !== undefined ? { result } : {}),
            }

            tx.update(ref, { actionPreview: updatedPreview })
            return {
                transitioned: true,
                previousStatus: preview.status,
                actionPreview: updatedPreview,
            }
        })
    }

    async clearThread(uid: string): Promise<number> {
        const col = this.messagesCollection(uid)
        let deletedCount = 0
        let hasMore = true

        while (hasMore) {
            const snapshot = await col.limit(500).get()
            if (snapshot.empty) {
                hasMore = false
                break
            }

            const batch = this.connector.firestore.batch()
            snapshot.docs.forEach((doc) => batch.delete(doc.ref))
            await batch.commit()
            deletedCount += snapshot.size

            hasMore = snapshot.size === 500
        }

        await this.releaseLock(uid)
        return deletedCount
    }
}
