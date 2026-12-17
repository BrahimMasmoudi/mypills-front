export type AssistantLocale = 'en' | 'fr'

export type AssistantErrorCode =
    | 'PERMISSION_DENIED'
    | 'QUOTA_EXCEEDED'
    | 'TOKEN_EXPIRED'
    | 'TOKEN_CONFLICT'
    | 'VALIDATION_ERROR'
    | 'AI_PROVIDER_ERROR'
    | 'BACKEND_ERROR'
    | 'FEATURE_DISABLED'

export type ActionPreviewStatus =
    | 'pending'
    | 'executing'
    | 'consumed'
    | 'cancelled'
    | 'expired'
    | 'failed'

export interface AssistantActionPreview {
    actionType: string
    summary: string
    args: Record<string, unknown>
    targetIds?: string[]
    status: ActionPreviewStatus
    expiresAt: number
    result?: Record<string, unknown>
}

export interface AssistantChoice {
    label: string
    value: string
}

export interface AssistantMessage {
    id: string
    role: 'user' | 'assistant'
    text: string
    locale: AssistantLocale
    schemaVersion: 1
    createdAt: Date | { toDate: () => Date }
    actionPreview?: AssistantActionPreview
    choices?: AssistantChoice[]
    errorCode?: AssistantErrorCode
}
