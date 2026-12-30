import { GoogleGenAI, Content, FunctionDeclaration, GenerateContentConfig } from '@google/genai'
import {
    AiToolDeclaration,
    AiTurnMessage,
    AiTurnResponse,
    AssistantAiGateway,
} from '../../../domain/gateway/assistant-ai-gateway'
import { AssistantLocale } from '../../../domain/entities/assistant'

export class GoogleAiAssistantAdapter implements AssistantAiGateway {
    constructor(
        private readonly ai: GoogleGenAI,
        private readonly modelName = 'gemini-2.5-flash',
        private readonly timeoutMs = 15000
    ) {}

    async generateTurn(input: {
        systemInstruction: string
        messages: AiTurnMessage[]
        tools: AiToolDeclaration[]
        locale: AssistantLocale
    }): Promise<AiTurnResponse> {
        const contents: Content[] = input.messages.map((m) => ({
            role: m.role,
            parts: m.parts.map((p) => {
                if (p.functionCall) {
                    return {
                        functionCall: p.functionCall,
                        ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {}),
                    }
                }
                if (p.functionResponse) {
                    return { functionResponse: p.functionResponse }
                }
                return { text: p.text ?? '' }
            }),
        }))

        const functionDeclarations: FunctionDeclaration[] = input.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parametersJsonSchema: t.parametersJsonSchema,
        }))

        const config: GenerateContentConfig = {
            temperature: 0.1,
            maxOutputTokens: 512,
            thinkingConfig: {
                thinkingBudget: 0,
            },
            systemInstruction: input.systemInstruction,
            tools: functionDeclarations.length > 0 ? [{ functionDeclarations }] : undefined,
        }

        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), this.timeoutMs)

        try {
            const generatePromise = this.ai.models.generateContent({
                model: this.modelName,
                contents,
                config: {
                    ...config,
                    abortSignal: controller.signal,
                },
            })

            const result = await generatePromise

            const candidate = result.candidates?.[0]
            const candidateParts = candidate?.content?.parts ?? []
            const partCalls = candidateParts
                .filter((p) => p.functionCall?.name)
                .map((p) => ({
                    name: p.functionCall!.name ?? '',
                    args: (p.functionCall!.args as Record<string, unknown>) ?? {},
                    ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {}),
                }))

            const functionCalls = partCalls.length > 0 ?
                partCalls :
                result.functionCalls?.map((fc) => ({
                    name: fc.name ?? '',
                    args: (fc.args as Record<string, unknown>) ?? {},
                })).filter((fc) => fc.name.length > 0)

            const usage = result.usageMetadata
            const textFromParts = candidateParts
                .filter((p) => typeof p.text === 'string' && !p.thought)
                .map((p) => p.text)
                .join('')

            return {
                text: textFromParts || undefined,
                functionCalls: functionCalls && functionCalls.length > 0 ? functionCalls : undefined,
                usageMetadata: usage ? {
                    promptTokens: usage.promptTokenCount ?? 0,
                    candidatesTokens: usage.candidatesTokenCount ?? 0,
                    totalTokens: usage.totalTokenCount ?? 0,
                } : undefined,
                finishReason: candidate?.finishReason,
            }
        } finally {
            clearTimeout(timer)
        }
    }
}
