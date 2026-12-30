export type AssistantLocale = 'en' | 'fr'

export type UserRole = 'normal' | 'super_user'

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

export type AssistantWriteActionType =
    | 'addMedication'
    | 'updateMedication'
    | 'deleteMedication'
    | 'updateMedicationQuantity'
    | 'createReminder'
    | 'updateReminder'
    | 'deleteReminder'

export interface ActionPrecondition {
    targetId: string
    exists: boolean
    updatedAt?: string
}

export interface AssistantActionPreview {
    actionType: AssistantWriteActionType
    summary: string
    args: Record<string, unknown>
    targetIds?: string[]
    preconditions?: ActionPrecondition[]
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
    createdAt: Date
    actionPreview?: AssistantActionPreview
    choices?: AssistantChoice[]
    errorCode?: AssistantErrorCode
}
