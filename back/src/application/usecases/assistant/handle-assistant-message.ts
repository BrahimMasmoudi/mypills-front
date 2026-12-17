import * as logger from 'firebase-functions/logger'
import { AuthData } from 'firebase-functions/v2/tasks'
import {
    AssistantActionPreview,
    AssistantChoice,
    AssistantErrorCode,
    AssistantLocale,
    AssistantMessage,
} from '../../../domain/entities/assistant'
import { AiTurnMessage, AssistantAiGateway } from '../../../domain/gateway/assistant-ai-gateway'
import { UsageGateway } from '../../../domain/gateway/usage-gateway'
import { AssistantThreadRepository } from '../../../domain/repositories/assistant/assistant-thread-repository'
import { UserRepository } from '../../../domain/repositories/user/user-repository'
import { AssistantToolRegistry, ToolConflictError, ToolValidationError } from './tool-registry'

const DAILY_ASSISTANT_LIMIT = 15
const MAX_CONSECUTIVE_OFF_TOPIC = 3
const MAX_INPUT_CHARS = 1500
const MAX_WINDOW_MESSAGES = 10
const MAX_WINDOW_CHARS = 4000
const MAX_TOOL_ITERATIONS = 4
const THREAD_LOCK_TTL_MS = 25000

export class AssistantUseCaseError extends Error {
    constructor(
        public readonly code: AssistantErrorCode,
        message: string
    ) {
        super(message)
    }
}

export class HandleAssistantMessage {
    constructor(
        private readonly userRepo: UserRepository,
        private readonly usageGateway: UsageGateway,
        private readonly threadRepo: AssistantThreadRepository,
        private readonly aiGateway: AssistantAiGateway,
        private readonly toolRegistry: AssistantToolRegistry
    ) {}

    async execute(
        rawMessage: string,
        locale: AssistantLocale,
        auth: AuthData,
        requestId: string
    ): Promise<{ messageId: string, assistantMessage: AssistantMessage }> {
        if (process.env.ASSISTANT_ENABLED === 'false') {
            throw new AssistantUseCaseError('FEATURE_DISABLED', 'Assistant is currently disabled.')
        }

        const role = await this.userRepo.getUserRole(auth.uid)
        if (role !== 'super_user') {
            logger.warn('Assistant access denied', {
                requestId,
                uid: auth.uid,
                reason: 'not_super_user',
            })
            throw new AssistantUseCaseError('PERMISSION_DENIED', 'Super user role required.')
        }

        const messageText = typeof rawMessage === 'string' ? rawMessage.trim() : ''
        if (!messageText || messageText.length > MAX_INPUT_CHARS) {
            throw new AssistantUseCaseError('VALIDATION_ERROR', 'Message must be between 1 and 1500 characters.')
        }

        const locked = await this.threadRepo.acquireLock(auth.uid, THREAD_LOCK_TTL_MS)
        if (!locked) {
            throw new AssistantUseCaseError('TOKEN_CONFLICT', 'Another assistant request is already in progress.')
        }

        let quotaReserved = false
        const startedAt = Date.now()

        try {
            try {
                await this.usageGateway.checkAndIncrementUsage(auth.uid, DAILY_ASSISTANT_LIMIT)
                quotaReserved = true
            } catch {
                throw new AssistantUseCaseError('QUOTA_EXCEEDED', 'Daily assistant quota exceeded.')
            }

            const history = await this.threadRepo.loadSlidingWindow(
                auth.uid,
                MAX_WINDOW_MESSAGES,
                MAX_WINDOW_CHARS
            )

            const recentAssistantMsgs = history.filter((m) => m.role === 'assistant').slice(-MAX_CONSECUTIVE_OFF_TOPIC)
            if (
                recentAssistantMsgs.length === MAX_CONSECUTIVE_OFF_TOPIC &&
                recentAssistantMsgs.every((m) => m.errorCode === 'VALIDATION_ERROR')
            ) {
                if (quotaReserved && this.usageGateway.releaseUsage) {
                    await this.usageGateway.releaseUsage(auth.uid).catch(() => undefined)
                }
                throw new AssistantUseCaseError('QUOTA_EXCEEDED', 'Too many consecutive off-topic requests.')
            }

            const turnMessages: AiTurnMessage[] = history.map((m) => ({
                role: m.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: m.text }],
            }))
            turnMessages.push({
                role: 'user',
                parts: [{ text: messageText }],
            })

            const systemInstruction = this.buildSystemInstruction(locale)
            const tools = this.toolRegistry.getDeclarations()

            let finalText = ''
            let actionPreview: AssistantActionPreview | undefined
            let pendingChoices: AssistantChoice[] | undefined
            let totalPromptTokens = 0
            let totalCandidatesTokens = 0
            let totalTokens = 0
            let lastFinishReason: string | undefined

            for (let hop = 0; hop < MAX_TOOL_ITERATIONS; hop++) {
                let aiResponse
                try {
                    aiResponse = await this.aiGateway.generateTurn({
                        systemInstruction,
                        messages: turnMessages,
                        tools,
                        locale,
                    })
                } catch (err: any) {
                    if (quotaReserved && this.usageGateway.releaseUsage) {
                        await this.usageGateway.releaseUsage(auth.uid).catch(() => undefined)
                    }
                    logger.error('Assistant AI provider failure', {
                        requestId,
                        uid: auth.uid,
                        threadId: 'default',
                        locale,
                        model: 'gemini-2.5-flash',
                        latencyMs: Date.now() - startedAt,
                        errorStatus: err?.status ?? err?.code ?? null,
                        errorMessage: err instanceof Error ? err.message.slice(0, 200) : 'Unknown error',
                    })
                    throw new AssistantUseCaseError('AI_PROVIDER_ERROR', 'AI provider request failed.')
                }

                if (aiResponse.usageMetadata) {
                    totalPromptTokens += aiResponse.usageMetadata.promptTokens
                    totalCandidatesTokens += aiResponse.usageMetadata.candidatesTokens
                    totalTokens += aiResponse.usageMetadata.totalTokens
                }
                lastFinishReason = aiResponse.finishReason

                const calls = aiResponse.functionCalls
                if (!calls || calls.length === 0) {
                    finalText = aiResponse.text?.trim() || this.fallbackText(locale)
                    break
                }

                const toolResponses: AiTurnMessage['parts'] = []
                let proposedWrite = false

                for (const call of calls) {
                    if (this.toolRegistry.isWriteTool(call.name)) {
                        try {
                            actionPreview = await this.toolRegistry.prepareWritePreview(
                                call.name,
                                call.args,
                                auth,
                                locale
                            )
                            finalText = this.writeProposalText(locale, actionPreview.summary)
                            logger.info('Assistant write action proposed', {
                                requestId,
                                uid: auth.uid,
                                threadId: 'default',
                                locale,
                                toolName: call.name,
                            })
                            proposedWrite = true
                            break
                        } catch (err) {
                            const zodErrorCode = err instanceof ToolValidationError ? err.zodErrorCode :
                                (err instanceof ToolConflictError ? 'CONFLICT' : 'INVALID_ARGS')
                            logger.warn('Assistant write tool validation failed', {
                                requestId,
                                uid: auth.uid,
                                threadId: 'default',
                                locale,
                                toolName: call.name,
                                zodErrorCode,
                            })
                            toolResponses.push({
                                functionResponse: {
                                    name: call.name,
                                    response: {
                                        error: err instanceof Error ? err.message : 'Validation failed',
                                    },
                                },
                            })
                        }
                    } else if (this.toolRegistry.isReadTool(call.name)) {
                        try {
                            const result = await this.toolRegistry.executeReadTool(call.name, call.args, auth)
                            if (
                                (call.name === 'searchMedications' || call.name === 'getInventory') &&
                                Array.isArray(result.medications) &&
                                result.medications.length > 1
                            ) {
                                pendingChoices = (result.medications as any[]).slice(0, 8).map((m) => ({
                                    label: `${m.name} (${m.quantity} ${m.unit ?? 'pills'})`,
                                    value: locale === 'fr' ?
                                        `Choisir ${m.name} (medicationId: ${m.medicationId})` :
                                        `Select ${m.name} (medicationId: ${m.medicationId})`,
                                }))
                            }
                            logger.info('Assistant read tool executed', {
                                requestId,
                                uid: auth.uid,
                                threadId: 'default',
                                locale,
                                toolName: call.name,
                            })
                            toolResponses.push({
                                functionResponse: {
                                    name: call.name,
                                    response: result,
                                },
                            })
                        } catch (err) {
                            const zodErrorCode = err instanceof ToolValidationError ? err.zodErrorCode : 'READ_ERROR'
                            logger.warn('Assistant read tool failed', {
                                requestId,
                                uid: auth.uid,
                                threadId: 'default',
                                locale,
                                toolName: call.name,
                                zodErrorCode,
                            })
                            toolResponses.push({
                                functionResponse: {
                                    name: call.name,
                                    response: {
                                        error: err instanceof Error ? err.message : 'Read failed',
                                    },
                                },
                            })
                        }
                    } else {
                        toolResponses.push({
                            functionResponse: {
                                name: call.name,
                                response: { error: 'Tool is not permitted.' },
                            },
                        })
                    }
                }

                if (proposedWrite) {
                    break
                }

                turnMessages.push({
                    role: 'model',
                    parts: calls.map((c) => ({
                        functionCall: { name: c.name, args: c.args },
                        ...(c.thoughtSignature ? { thoughtSignature: c.thoughtSignature } : {}),
                    })),
                })
                turnMessages.push({
                    role: 'user',
                    parts: toolResponses,
                })

                if (hop === MAX_TOOL_ITERATIONS - 1 && !finalText) {
                    finalText = this.fallbackText(locale)
                }
            }

            const isOffTopic = finalText.startsWith('[OFF_TOPIC]')
            const cleanedText = (isOffTopic ? finalText.replace(/^\[OFF_TOPIC\]\s*/, '') : finalText) ||
                this.fallbackText(locale)

            const now = new Date()
            const userMsg: Omit<AssistantMessage, 'id'> = {
                role: 'user',
                text: messageText,
                locale,
                schemaVersion: 1,
                createdAt: now,
            }
            const assistantMsg: Omit<AssistantMessage, 'id'> = {
                role: 'assistant',
                text: cleanedText,
                locale,
                schemaVersion: 1,
                createdAt: new Date(now.getTime() + 1),
                ...(isOffTopic ? { errorCode: 'VALIDATION_ERROR' as const } : {}),
                ...(actionPreview ? { actionPreview } : {}),
                ...(!isOffTopic && !actionPreview && pendingChoices ? { choices: pendingChoices } : {}),
            }

            const { assistantMessageId } = await this.threadRepo.saveTurnMessages(auth.uid, userMsg, assistantMsg)

            logger.info('Assistant turn completed', {
                requestId,
                uid: auth.uid,
                threadId: 'default',
                locale,
                resolutionPath: 'gemini_fallback',
                model: 'gemini-2.5-flash',
                latencyMs: Date.now() - startedAt,
                tokenUsage: {
                    promptTokens: totalPromptTokens,
                    candidatesTokens: totalCandidatesTokens,
                    totalTokens,
                },
                finishReason: lastFinishReason ?? 'STOP',
            })

            return {
                messageId: assistantMessageId,
                assistantMessage: {
                    id: assistantMessageId,
                    ...assistantMsg,
                },
            }
        } finally {
            await this.threadRepo.releaseLock(auth.uid).catch(() => undefined)
        }
    }

    private buildSystemInstruction(locale: AssistantLocale): string {
        const langName = locale === 'fr' ? 'French' : 'English'
        const todayIso = new Date().toISOString().split('T')[0]
        return [
            `You are the MyPills inventory and reminder assistant. Respond in ${langName}.`,
            `Today's date is ${todayIso}.`,
            'Scope: ONLY manage medication inventory and reminders using the registered tools.',
            'INVENTORY LOOKUP RULE: Whenever the user mentions a medication name to add, take, use, remove, or adjust quantity (e.g., "ajouter 2 comprimés spasfon", "I used 2 pills of Doliprane"), ALWAYS call searchMedications first to check if it already exists in their cabinet.',
            'If searchMedications finds an existing match, use updateMedicationQuantity (deltaUnits or deltaBoxes) on that medicationId—do NOT ask for expiryDate or unitsPerBox.',
            'Only ask for missing addMedication fields (complete YYYY-MM-DD expiryDate, numberOfBoxes, unitsPerBox) if searchMedications returns no match.',
            'IMPORTANT: Quantity statements like "ajouter 2 comprimés" or "j\'ai pris 2 comprimés" are inventory updates, NOT medical advice. Never refuse inventory updates as medical advice or prefix them with [OFF_TOPIC].',
            'STRICTLY FORBIDDEN: Only refuse actual medical questions (symptoms, what to take for an illness, dosage recommendations) and redirect those to the Advisor page (/advisor).',
            'STRICTLY FORBIDDEN: Never offer Tunisian drug lookup or prescription/document link sharing; redirect users to the Medications or Prescriptions screens.',
            'If a request is truly off-topic (unrelated to MyPills medication inventory or reminders) or requests medical advice, start your refusal with "[OFF_TOPIC] ".',
            'If required parameters are still missing after searching, or multiple medications match, ask a concise clarifying question instead of guessing.',
        ].join('\n')
    }

    private writeProposalText(locale: AssistantLocale, summary: string): string {
        return locale === 'fr' ?
            `Action proposée : ${summary}. Veuillez confirmer ou annuler ci-dessous.` :
            `Proposed action: ${summary}. Please confirm or cancel below.`
    }

    private fallbackText(locale: AssistantLocale): string {
        return locale === 'fr' ?
            'Je n\'ai pas pu finaliser cette demande. Pouvez-vous préciser votre demande ?' :
            'I could not complete that request. Could you clarify what you would like to do?'
    }
}
