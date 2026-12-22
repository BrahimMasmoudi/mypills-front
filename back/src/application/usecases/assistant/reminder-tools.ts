import { AuthData } from 'firebase-functions/v2/tasks'
import { ReminderRepository } from '../../../domain/repositories/reminder/reminder-repository'
import { CreateReminder } from '../reminder/create-reminder'
import { UpdateRemindersStatus } from '../reminder/update-reminders-status'
import { DeleteReminders } from '../reminder/delete-reminders'
import { Reminder, ReminderStatus } from '../../../domain/entities/reminder'
import {
    AssistantActionPreview,
    AssistantLocale,
    AssistantWriteActionType,
} from '../../../domain/entities/assistant'
import { MedicationToolHandler } from './medication-tools'
import {
    MAX_READ_ITEMS,
    ToolConflictError,
    ToolValidationError,
    createReminderSchema,
    deleteReminderSchema,
    getRemindersSchema,
    parseToolArgs,
    updateReminderSchema,
} from './tool-schemas'

export class ReminderToolHandler {
    constructor(
        private readonly reminderRepo: ReminderRepository,
        private readonly createReminderUseCase: CreateReminder,
        private readonly updateRemindersStatusUseCase: UpdateRemindersStatus,
        private readonly deleteRemindersUseCase: DeleteReminders,
        private readonly medicationTools: MedicationToolHandler
    ) {}

    async executeRead(
        name: string,
        rawArgs: Record<string, unknown>,
        auth: AuthData
    ): Promise<Record<string, unknown>> {
        if (name !== 'getReminders') {
            throw new ToolValidationError('UNKNOWN_TOOL', `Unknown reminder read tool: ${name}`)
        }

        const parsed = parseToolArgs(getRemindersSchema, rawArgs)
        const reminders = await this.reminderRepo.listByUserId(auth.uid)
        const filtered = parsed.status ? reminders.filter((r) => r.status === parsed.status) : reminders
        const sliced = filtered.slice(0, MAX_READ_ITEMS)
        return {
            reminders: sliced.map((r) => ({
                reminderId: r.reminderId,
                medName: r.medName,
                sicknessName: r.sicknessName,
                quantity: r.quantity,
                unit: r.unit ?? 'pills',
                scheduledTime: r.scheduledTime instanceof Date ? r.scheduledTime.toISOString() : r.scheduledTime,
                status: r.status,
            })),
            totalCount: filtered.length,
            truncated: filtered.length > MAX_READ_ITEMS,
        }
    }

    async prepareWritePreview(
        name: AssistantWriteActionType,
        rawArgs: Record<string, unknown>,
        auth: AuthData,
        locale: AssistantLocale,
        expiresAt: number
    ): Promise<AssistantActionPreview> {
        if (name === 'createReminder') {
            const args = parseToolArgs(createReminderSchema, rawArgs)
            const med = await this.medicationTools.requireOwnedMedication(args.medicationId, auth)
            const summary = locale === 'fr' ?
                `Créer un rappel pour ${med.name} (${args.scheduledTime})` :
                `Create reminder for ${med.name} (${args.scheduledTime})`
            return {
                actionType: name,
                summary,
                args,
                targetIds: [med.medicationId],
                preconditions: [this.medicationTools.medPrecondition(med)],
                status: 'pending',
                expiresAt,
            }
        }

        if (name === 'updateReminder') {
            const args = parseToolArgs(updateReminderSchema, rawArgs)
            const reminder = await this.requireOwnedReminder(args.reminderId, auth.uid)
            const summary = locale === 'fr' ?
                `Mettre à jour le rappel pour ${reminder.medName}` :
                `Update reminder for ${reminder.medName}`
            return {
                actionType: name,
                summary,
                args,
                targetIds: [reminder.reminderId],
                preconditions: [{ targetId: reminder.reminderId, exists: true }],
                status: 'pending',
                expiresAt,
            }
        }

        if (name === 'deleteReminder') {
            const args = parseToolArgs(deleteReminderSchema, rawArgs)
            const reminders = await Promise.all(args.reminderIds.map((id) => this.requireOwnedReminder(id, auth.uid)))
            const summary = locale === 'fr' ?
                `Supprimer ${reminders.length} rappel(s) : ${reminders.map((r) => r.medName).join(', ')}` :
                `Delete ${reminders.length} reminder(s): ${reminders.map((r) => r.medName).join(', ')}`
            return {
                actionType: name,
                summary,
                args,
                targetIds: reminders.map((r) => r.reminderId),
                preconditions: reminders.map((r) => ({ targetId: r.reminderId, exists: true })),
                status: 'pending',
                expiresAt,
            }
        }

        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown reminder write tool: ${name}`)
    }

    async executeConfirmedWrite(
        preview: AssistantActionPreview,
        auth: AuthData
    ): Promise<Record<string, unknown>> {
        const { actionType, args, preconditions } = preview

        if (actionType === 'createReminder') {
            const parsed = parseToolArgs(createReminderSchema, args)
            const med = await this.medicationTools.requireOwnedMedication(parsed.medicationId, auth)
            this.medicationTools.assertMedPrecondition(med, preconditions?.[0])

            const [datePart, timePart] = parsed.scheduledTime.split('T')
            const timeHHmm = timePart.slice(0, 5)
            await this.createReminderUseCase.execute(auth.uid, {
                sicknessName: parsed.sicknessName,
                medication: {
                    name: med.name,
                    medicationId: med.medicationId,
                    unit: med.unit ?? 'pills',
                },
                startDate: datePart,
                endDate: datePart,
                doses: [{ time: timeHHmm, quantity: String(parsed.quantity) }],
                timezone: parsed.timezone ?? 'Europe/Paris',
            })
            return { medicationId: med.medicationId, scheduledTime: parsed.scheduledTime }
        }

        if (actionType === 'updateReminder') {
            const parsed = parseToolArgs(updateReminderSchema, args)
            await this.requireOwnedReminder(parsed.reminderId, auth.uid)
            if (parsed.scheduledTime) {
                await this.reminderRepo.updateReminderTime(parsed.reminderId, new Date(parsed.scheduledTime), auth.uid)
            }
            if (parsed.status) {
                await this.updateRemindersStatusUseCase.execute([parsed.reminderId], parsed.status as ReminderStatus, false, auth.uid)
            }
            return { reminderId: parsed.reminderId, updated: true }
        }

        if (actionType === 'deleteReminder') {
            const parsed = parseToolArgs(deleteReminderSchema, args)
            await Promise.all(parsed.reminderIds.map((id) => this.requireOwnedReminder(id, auth.uid)))
            await this.deleteRemindersUseCase.execute(parsed.reminderIds, auth.uid)
            return { deletedIds: parsed.reminderIds }
        }

        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown reminder write tool: ${actionType}`)
    }

    private async requireOwnedReminder(reminderId: string, uid: string): Promise<Reminder> {
        const reminder = await this.reminderRepo.getById(reminderId)
        if (!reminder || reminder.userId !== uid) {
            throw new ToolConflictError('Reminder not found or unauthorized.')
        }
        return reminder
    }
}
