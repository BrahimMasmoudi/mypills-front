import { AssistantLocale } from '../entities/assistant'

export interface AiTurnPart {
    text?: string
    thoughtSignature?: string
    functionCall?: {
        name: string
        args: Record<string, unknown>
    }
    functionResponse?: {
        name: string
        response: Record<string, unknown>
    }
}

export interface AiTurnMessage {
    role: 'user' | 'model'
    parts: AiTurnPart[]
}

export interface AiToolDeclaration {
    name: string
    description: string
    parametersJsonSchema: Record<string, unknown>
}

export interface AiUsageMetadata {
    promptTokens: number
    candidatesTokens: number
    totalTokens: number
}

export interface AiTurnResponse {
    text?: string
    functionCalls?: {
        name: string
        args: Record<string, unknown>
        thoughtSignature?: string
    }[]
    usageMetadata?: AiUsageMetadata
    finishReason?: string
}

export interface AssistantAiGateway {
    generateTurn(input: {
        systemInstruction: string
        messages: AiTurnMessage[]
        tools: AiToolDeclaration[]
        locale: AssistantLocale
    }): Promise<AiTurnResponse>
}
