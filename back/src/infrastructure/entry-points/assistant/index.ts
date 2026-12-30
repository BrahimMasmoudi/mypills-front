import { randomUUID } from 'crypto'
import { FunctionsErrorCode, HttpsError, onCall } from 'firebase-functions/v2/https'
import { $aiConnector, $firebaseConnector } from '../../config/firebase'
import { createSchedulerAdapter } from '../../config/scheduler'
import { FirestoreUserRepositoryAdapter } from '../../adapters/user/firestore-user-repository-adapter'
import { FirestoreUsageRepositoryAdapter } from '../../adapters/persistence/firestore-usage-repository-adapter'
import { FirestoreMedicationRepositoryAdapter } from '../../adapters/persistence/firestore-medication-repository-adapter'
import { FirestoreReminderRepositoryAdapter } from '../../adapters/reminder/FirestoreReminderRepositoryAdapter'
import { FirestoreAssistantThreadAdapter } from '../../adapters/persistence/firestore-assistant-thread-adapter'
import { GoogleAiAssistantAdapter } from '../../adapters/external/google-ai-assistant-adapter'
import { FirebaseFcmAdapter } from '../../adapters/messaging/firebase-fcm-adapter'
import { CreateReminder } from '../../../application/usecases/reminder/create-reminder'
import { UpdateRemindersStatus } from '../../../application/usecases/reminder/update-reminders-status'
import { DeleteReminders } from '../../../application/usecases/reminder/delete-reminders'
import { AssistantToolRegistry } from '../../../application/usecases/assistant/tool-registry'
import {
    AssistantUseCaseError,
    HandleAssistantMessage,
} from '../../../application/usecases/assistant/handle-assistant-message'
import { ConfirmAssistantAction } from '../../../application/usecases/assistant/confirm-assistant-action'
import { ClearAssistantThread } from '../../../application/usecases/assistant/clear-assistant-thread'
import { AssistantErrorCode, AssistantLocale } from '../../../domain/entities/assistant'

const ERROR_CODE_MAP: Record<AssistantErrorCode, FunctionsErrorCode> = {
    PERMISSION_DENIED: 'permission-denied',
    QUOTA_EXCEEDED: 'resource-exhausted',
    VALIDATION_ERROR: 'invalid-argument',
    TOKEN_EXPIRED: 'failed-precondition',
    TOKEN_CONFLICT: 'failed-precondition',
    AI_PROVIDER_ERROR: 'internal',
    BACKEND_ERROR: 'internal',
    FEATURE_DISABLED: 'unavailable',
}

function mapUseCaseError(error: unknown): HttpsError {
    if (error instanceof AssistantUseCaseError) {
        return new HttpsError(
            ERROR_CODE_MAP[error.code] ?? 'internal',
            error.message,
            { code: error.code }
        )
    }
    if (error instanceof HttpsError) {
        return error
    }
    return new HttpsError('internal', 'Assistant request failed.', { code: 'BACKEND_ERROR' })
}

function buildToolRegistry(): AssistantToolRegistry {
    const scheduler = createSchedulerAdapter()
    const medicationRepo = new FirestoreMedicationRepositoryAdapter($firebaseConnector)
    const reminderRepo = new FirestoreReminderRepositoryAdapter($firebaseConnector, scheduler)
    const userRepo = new FirestoreUserRepositoryAdapter($firebaseConnector)
    const fcmAdapter = new FirebaseFcmAdapter()

    return new AssistantToolRegistry(
        medicationRepo,
        reminderRepo,
        new CreateReminder(reminderRepo),
        new UpdateRemindersStatus(reminderRepo, scheduler, medicationRepo, userRepo, fcmAdapter),
        new DeleteReminders(reminderRepo)
    )
}

export const assistantChat = onCall(
    {
        region: 'europe-west3',
        enforceAppCheck: true,
    },
    async ({ data, auth }) => {
        if (!auth?.uid) {
            throw new HttpsError('unauthenticated', 'The function must be called while authenticated.')
        }

        const locale: AssistantLocale = data?.locale === 'fr' ? 'fr' : 'en'
        const message = data?.message
        const requestId = randomUUID()

        const userRepo = new FirestoreUserRepositoryAdapter($firebaseConnector)
        const usageGateway = new FirestoreUsageRepositoryAdapter($firebaseConnector, 'assistant_usage')
        const threadRepo = new FirestoreAssistantThreadAdapter($firebaseConnector)
        const aiGateway = new GoogleAiAssistantAdapter($aiConnector.ai)
        const toolRegistry = buildToolRegistry()

        const useCase = new HandleAssistantMessage(
            userRepo,
            usageGateway,
            threadRepo,
            aiGateway,
            toolRegistry
        )

        try {
            return await useCase.execute(message, locale, auth, requestId)
        } catch (error) {
            throw mapUseCaseError(error)
        }
    }
)

export const assistantConfirm = onCall(
    {
        region: 'europe-west3',
        enforceAppCheck: true,
    },
    async ({ data, auth }) => {
        if (!auth?.uid) {
            throw new HttpsError('unauthenticated', 'The function must be called while authenticated.')
        }

        const messageId = data?.messageId
        const action = data?.action === 'cancel' ? 'cancel' : 'confirm'
        const requestId = randomUUID()

        const userRepo = new FirestoreUserRepositoryAdapter($firebaseConnector)
        const threadRepo = new FirestoreAssistantThreadAdapter($firebaseConnector)
        const toolRegistry = buildToolRegistry()

        const useCase = new ConfirmAssistantAction(userRepo, threadRepo, toolRegistry)

        try {
            return await useCase.execute(messageId, action, auth, requestId)
        } catch (error) {
            throw mapUseCaseError(error)
        }
    }
)

export const assistantClearThread = onCall(
    {
        region: 'europe-west3',
        enforceAppCheck: true,
    },
    async ({ auth }) => {
        if (!auth?.uid) {
            throw new HttpsError('unauthenticated', 'The function must be called while authenticated.')
        }

        const requestId = randomUUID()
        const userRepo = new FirestoreUserRepositoryAdapter($firebaseConnector)
        const threadRepo = new FirestoreAssistantThreadAdapter($firebaseConnector)

        const useCase = new ClearAssistantThread(userRepo, threadRepo)

        try {
            return await useCase.execute(auth, requestId)
        } catch (error) {
            throw mapUseCaseError(error)
        }
    }
)
