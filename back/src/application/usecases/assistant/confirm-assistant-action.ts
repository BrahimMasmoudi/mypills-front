import * as logger from 'firebase-functions/logger'
import { AuthData } from 'firebase-functions/v2/tasks'
import { AssistantThreadRepository } from '../../../domain/repositories/assistant/assistant-thread-repository'
import { UserRepository } from '../../../domain/repositories/user/user-repository'
import { AssistantToolRegistry, ToolConflictError, ToolValidationError } from './tool-registry'
import { AssistantUseCaseError } from './handle-assistant-message'

export class ConfirmAssistantAction {
    constructor(
        private readonly userRepo: UserRepository,
        private readonly threadRepo: AssistantThreadRepository,
        private readonly toolRegistry: AssistantToolRegistry
    ) {}

    async execute(
        messageId: string,
        action: 'confirm' | 'cancel',
        auth: AuthData,
        requestId: string
    ): Promise<{ status: 'consumed' | 'cancelled', result?: Record<string, unknown> }> {
        if (process.env.ASSISTANT_ENABLED === 'false') {
            throw new AssistantUseCaseError('FEATURE_DISABLED', 'Assistant is currently disabled.')
        }

        const role = await this.userRepo.getUserRole(auth.uid)
        if (role !== 'super_user') {
            logger.warn('Assistant confirm access denied', {
                requestId,
                uid: auth.uid,
                reason: 'not_super_user',
            })
            throw new AssistantUseCaseError('PERMISSION_DENIED', 'Super user role required.')
        }

        if (!messageId || typeof messageId !== 'string') {
            throw new AssistantUseCaseError('VALIDATION_ERROR', 'messageId is required.')
        }

        const existing = await this.threadRepo.getMessageActionPreview(auth.uid, messageId)
        if (!existing) {
            throw new AssistantUseCaseError('VALIDATION_ERROR', 'Action preview not found.')
        }

        if (existing.status === 'consumed') {
            logger.info('Assistant confirmation replay', {
                requestId,
                uid: auth.uid,
                actionType: existing.actionType,
                confirmationOutcome: 'replay_blocked',
            })
            return { status: 'consumed', result: existing.result }
        }

        if (existing.status === 'cancelled') {
            return { status: 'cancelled' }
        }

        if (existing.expiresAt <= Date.now()) {
            await this.threadRepo.transitionActionStatus(auth.uid, messageId, ['pending'], 'expired')
            logger.info('Assistant confirmation expired', {
                requestId,
                uid: auth.uid,
                actionType: existing.actionType,
                confirmationOutcome: 'expired',
            })
            throw new AssistantUseCaseError('TOKEN_EXPIRED', 'Confirmation window has expired.')
        }

        if (action === 'cancel') {
            const txRes = await this.threadRepo.transitionActionStatus(
                auth.uid,
                messageId,
                ['pending'],
                'cancelled'
            )
            if (!txRes.transitioned) {
                throw new AssistantUseCaseError('TOKEN_CONFLICT', 'Action can no longer be cancelled.')
            }
            logger.info('Assistant action cancelled', {
                requestId,
                uid: auth.uid,
                actionType: existing.actionType,
                confirmationOutcome: 'cancelled',
            })
            return { status: 'cancelled' }
        }

        // Two-phase lock: pending -> executing
        const lockRes = await this.threadRepo.transitionActionStatus(
            auth.uid,
            messageId,
            ['pending'],
            'executing'
        )
        if (!lockRes.transitioned || !lockRes.actionPreview) {
            if (lockRes.previousStatus === 'consumed') {
                return { status: 'consumed', result: lockRes.actionPreview?.result }
            }
            throw new AssistantUseCaseError('TOKEN_CONFLICT', 'Action is already executing or finalized.')
        }

        try {
            const result = await this.toolRegistry.executeConfirmedWrite(lockRes.actionPreview, auth)
            await this.threadRepo.transitionActionStatus(
                auth.uid,
                messageId,
                ['executing'],
                'consumed',
                result
            )
            logger.info('Assistant action confirmed', {
                requestId,
                uid: auth.uid,
                actionType: lockRes.actionPreview.actionType,
                confirmationOutcome: 'consumed',
            })
            return { status: 'consumed', result }
        } catch (err) {
            await this.threadRepo.transitionActionStatus(
                auth.uid,
                messageId,
                ['executing'],
                'failed'
            ).catch(() => undefined)

            if (err instanceof ToolConflictError) {
                throw new AssistantUseCaseError('TOKEN_CONFLICT', err.message)
            }
            if (err instanceof ToolValidationError) {
                throw new AssistantUseCaseError('VALIDATION_ERROR', err.message)
            }
            throw new AssistantUseCaseError('BACKEND_ERROR', 'Failed to execute confirmed action.')
        }
    }
}
