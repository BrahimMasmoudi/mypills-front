export type AssistantLocale = 'en' | 'fr'

export type AssistantTemplateId =
    | 'expiring'
    | 'reminders'
    | 'updateStock'
    | 'deleteMedication'

export type AssistantMessageSource = 'local' | 'cloud'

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

export interface LocalAssistantAction {
    storeAction: 'deletePills'
    medicationId: string
}

export interface AssistantActionPreview {
    actionType: string
    summary: string
    args: Record<string, unknown>
    targetIds?: string[]
    status: ActionPreviewStatus
    expiresAt: number
    result?: Record<string, unknown>
    localAction?: LocalAssistantAction
}

export interface AssistantChoice {
    label: string
    value: string
}

export interface AssistantReminderItem {
    reminderId: string
    medName: string
    quantity: string | number
    unit?: string
    scheduledTime: string
    status: 'pending' | 'done' | 'failed'
}

export interface AssistantMessage {
    id: string
    role: 'user' | 'assistant'
    text: string
    locale: AssistantLocale
    schemaVersion: 1
    createdAt: Date | { toDate: () => Date }
    source?: AssistantMessageSource
    actionPreview?: AssistantActionPreview
    choices?: AssistantChoice[]
    reminders?: AssistantReminderItem[]
    errorCode?: AssistantErrorCode
}

export type TemplateExecutionParams =
    | { templateId: 'expiring'; withinDays: number }
    | { templateId: 'reminders'; status: 'pending' | 'done' | 'all' }
    | {
        templateId: 'updateStock'
        direction: 'used' | 'added'
        amount: number
        unitType: 'pills' | 'boxes'
        medicationId: string
    }
    | { templateId: 'deleteMedication'; medicationId: string }
