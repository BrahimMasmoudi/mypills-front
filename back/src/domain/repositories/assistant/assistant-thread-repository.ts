import { ActionPreviewStatus, AssistantActionPreview, AssistantMessage } from '../../entities/assistant'

export interface AssistantThreadRepository {
    acquireLock(uid: string, ttlMs: number): Promise<boolean>
    releaseLock(uid: string): Promise<void>
    loadSlidingWindow(uid: string, maxMessages: number, maxChars: number): Promise<AssistantMessage[]>
    saveTurnMessages(
        uid: string,
        userMessage: Omit<AssistantMessage, 'id'>,
        assistantMessage: Omit<AssistantMessage, 'id'>
    ): Promise<{ userMessageId: string, assistantMessageId: string }>
    getMessageActionPreview(uid: string, messageId: string): Promise<AssistantActionPreview | null>
    transitionActionStatus(
        uid: string,
        messageId: string,
        expectedStatuses: ActionPreviewStatus[],
        nextStatus: ActionPreviewStatus,
        result?: Record<string, unknown>
    ): Promise<{
        transitioned: boolean
        previousStatus?: ActionPreviewStatus
        actionPreview?: AssistantActionPreview
    }>
    clearThread(uid: string): Promise<number>
}
