import * as logger from 'firebase-functions/logger'
import { AuthData } from 'firebase-functions/v2/tasks'
import { AssistantThreadRepository } from '../../../domain/repositories/assistant/assistant-thread-repository'
import { UserRepository } from '../../../domain/repositories/user/user-repository'
import { AssistantUseCaseError } from './handle-assistant-message'

export class ClearAssistantThread {
    constructor(
        private readonly userRepo: UserRepository,
        private readonly threadRepo: AssistantThreadRepository
    ) {}

    async execute(auth: AuthData, requestId: string): Promise<{ deletedCount: number }> {
        if (process.env.ASSISTANT_ENABLED === 'false') {
            throw new AssistantUseCaseError('FEATURE_DISABLED', 'Assistant is currently disabled.')
        }

        const role = await this.userRepo.getUserRole(auth.uid)
        if (role !== 'super_user') {
            logger.warn('Assistant clearThread access denied', {
                requestId,
                uid: auth.uid,
                reason: 'not_super_user',
            })
            throw new AssistantUseCaseError('PERMISSION_DENIED', 'Super user role required.')
        }

        const deletedCount = await this.threadRepo.clearThread(auth.uid)
        logger.info('Assistant thread cleared', {
            requestId,
            uid: auth.uid,
            threadId: 'default',
            deletedCount,
        })
        return { deletedCount }
    }
}
