import { AuthData } from 'firebase-functions/v2/tasks'
import { MedicationRepository } from '../../../domain/repositories/medication/medication-repository'
import { ReminderRepository } from '../../../domain/repositories/reminder/reminder-repository'
import { CreateReminder } from '../reminder/create-reminder'
import { UpdateRemindersStatus } from '../reminder/update-reminders-status'
import { DeleteReminders } from '../reminder/delete-reminders'
import { AiToolDeclaration } from '../../../domain/gateway/assistant-ai-gateway'
import {
    AssistantActionPreview,
    AssistantLocale,
    AssistantWriteActionType,
} from '../../../domain/entities/assistant'
import { MedicationToolHandler } from './medication-tools'
import { ReminderToolHandler } from './reminder-tools'
import {
    CONFIRMATION_TTL_MS,
    ToolValidationError,
    buildToolDeclarations,
} from './tool-schemas'

export { ToolConflictError, ToolValidationError } from './tool-schemas'

const MEDICATION_READ_TOOLS = new Set([
    'searchMedications',
    'getMedicationDetails',
    'getInventory',
    'getExpiringMedications',
])

const REMINDER_READ_TOOLS = new Set(['getReminders'])

const MEDICATION_WRITE_TOOLS = new Set<AssistantWriteActionType>([
    'addMedication',
    'updateMedication',
    'deleteMedication',
    'updateMedicationQuantity',
])

const REMINDER_WRITE_TOOLS = new Set<AssistantWriteActionType>([
    'createReminder',
    'updateReminder',
    'deleteReminder',
])

export class AssistantToolRegistry {
    private readonly medicationTools: MedicationToolHandler
    private readonly reminderTools: ReminderToolHandler

    constructor(
        medicationRepo: MedicationRepository,
        reminderRepo: ReminderRepository,
        createReminderUseCase: CreateReminder,
        updateRemindersStatusUseCase: UpdateRemindersStatus,
        deleteRemindersUseCase: DeleteReminders
    ) {
        this.medicationTools = new MedicationToolHandler(medicationRepo)
        this.reminderTools = new ReminderToolHandler(
            reminderRepo,
            createReminderUseCase,
            updateRemindersStatusUseCase,
            deleteRemindersUseCase,
            this.medicationTools
        )
    }

    getDeclarations(): AiToolDeclaration[] {
        return buildToolDeclarations()
    }

    isReadTool(name: string): boolean {
        return MEDICATION_READ_TOOLS.has(name) || REMINDER_READ_TOOLS.has(name)
    }

    isWriteTool(name: string): name is AssistantWriteActionType {
        return (
            MEDICATION_WRITE_TOOLS.has(name as AssistantWriteActionType) ||
            REMINDER_WRITE_TOOLS.has(name as AssistantWriteActionType)
        )
    }

    async executeReadTool(
        name: string,
        rawArgs: Record<string, unknown>,
        auth: AuthData
    ): Promise<Record<string, unknown>> {
        if (MEDICATION_READ_TOOLS.has(name)) {
            return this.medicationTools.executeRead(name, rawArgs, auth)
        }
        if (REMINDER_READ_TOOLS.has(name)) {
            return this.reminderTools.executeRead(name, rawArgs, auth)
        }
        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown read tool: ${name}`)
    }

    async prepareWritePreview(
        name: AssistantWriteActionType,
        rawArgs: Record<string, unknown>,
        auth: AuthData,
        locale: AssistantLocale
    ): Promise<AssistantActionPreview> {
        const expiresAt = Date.now() + CONFIRMATION_TTL_MS
        if (MEDICATION_WRITE_TOOLS.has(name)) {
            return this.medicationTools.prepareWritePreview(name, rawArgs, auth, locale, expiresAt)
        }
        if (REMINDER_WRITE_TOOLS.has(name)) {
            return this.reminderTools.prepareWritePreview(name, rawArgs, auth, locale, expiresAt)
        }
        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown write tool: ${name}`)
    }

    async executeConfirmedWrite(
        preview: AssistantActionPreview,
        auth: AuthData
    ): Promise<Record<string, unknown>> {
        if (MEDICATION_WRITE_TOOLS.has(preview.actionType)) {
            return this.medicationTools.executeConfirmedWrite(preview, auth)
        }
        if (REMINDER_WRITE_TOOLS.has(preview.actionType)) {
            return this.reminderTools.executeConfirmedWrite(preview, auth)
        }
        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown write tool: ${preview.actionType}`)
    }
}
