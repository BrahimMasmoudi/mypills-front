import { z } from 'zod'
import { AuthData } from 'firebase-functions/v2/tasks'
import { MedicationRepository } from '../../../domain/repositories/medication/medication-repository'
import { ReminderRepository } from '../../../domain/repositories/reminder/reminder-repository'
import { CreateReminder } from '../reminder/create-reminder'
import { UpdateRemindersStatus } from '../reminder/update-reminders-status'
import { DeleteReminders } from '../reminder/delete-reminders'
import { Medication } from '../../../domain/entities/medication'
import { Reminder, ReminderStatus } from '../../../domain/entities/reminder'
import { AiToolDeclaration } from '../../../domain/gateway/assistant-ai-gateway'
import {
    ActionPrecondition,
    AssistantActionPreview,
    AssistantLocale,
    AssistantWriteActionType,
} from '../../../domain/entities/assistant'

const MAX_READ_ITEMS = 25
const CONFIRMATION_TTL_MS = 10 * 60 * 1000

export class ToolValidationError extends Error {
    constructor(public readonly zodErrorCode: string, message: string) {
        super(message)
    }
}

export class ToolConflictError extends Error {
    constructor(message: string) {
        super(message)
    }
}

// --- Read-only Zod Schemas ---

export const searchMedicationsSchema = z.object({
    query: z.string().trim().min(1).max(100),
})

export const getMedicationDetailsSchema = z.object({
    medicationId: z.string().trim().min(1),
})

export const getInventorySchema = z.object({
    includeExpired: z.boolean().optional(),
})

export const getExpiringMedicationsSchema = z.object({
    withinDays: z.number().int().min(1).max(365),
})

export const getRemindersSchema = z.object({
    status: z.enum(['pending', 'done', 'failed']).optional(),
})

// --- Write Zod Schemas ---

export const addMedicationSchema = z.object({
    name: z.string().trim().min(1).max(120),
    numberOfBoxes: z.number().int().min(1).max(100),
    unitsPerBox: z.number().int().min(1).max(500),
    expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Complete YYYY-MM-DD date is required'),
    unit: z.enum(['pills', 'ml']).optional(),
})

export const updateMedicationSchema = z.object({
    medicationId: z.string().trim().min(1),
    name: z.string().trim().min(1).max(120).optional(),
    expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Complete YYYY-MM-DD date is required').optional(),
    numberOfBoxes: z.number().int().min(0).max(100).optional(),
    unitsPerBox: z.number().int().min(1).max(500).optional(),
})

export const deleteMedicationSchema = z.object({
    medicationIds: z.array(z.string().trim().min(1)).min(1).max(20),
})

export const updateMedicationQuantitySchema = z.object({
    medicationId: z.string().trim().min(1),
    deltaBoxes: z.number().int().min(-50).max(50).optional(),
    deltaUnits: z.number().int().min(-500).max(500).optional(),
})

export const createReminderSchema = z.object({
    medicationId: z.string().trim().min(1),
    sicknessName: z.string().trim().min(1).max(120),
    scheduledTime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'ISO date-time YYYY-MM-DDTHH:mm is required'),
    quantity: z.number().positive().max(100),
    timezone: z.string().trim().min(1).max(60).optional(),
})

export const updateReminderSchema = z.object({
    reminderId: z.string().trim().min(1),
    scheduledTime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'ISO date-time YYYY-MM-DDTHH:mm is required').optional(),
    status: z.enum(['pending', 'done', 'failed']).optional(),
})

export const deleteReminderSchema = z.object({
    reminderIds: z.array(z.string().trim().min(1)).min(1).max(20),
})

const READ_TOOLS = new Set([
    'searchMedications',
    'getMedicationDetails',
    'getInventory',
    'getExpiringMedications',
    'getReminders',
])

const WRITE_TOOLS = new Set<AssistantWriteActionType>([
    'addMedication',
    'updateMedication',
    'deleteMedication',
    'updateMedicationQuantity',
    'createReminder',
    'updateReminder',
    'deleteReminder',
])

export class AssistantToolRegistry {
    constructor(
        private readonly medicationRepo: MedicationRepository,
        private readonly reminderRepo: ReminderRepository,
        private readonly createReminderUseCase: CreateReminder,
        private readonly updateRemindersStatusUseCase: UpdateRemindersStatus,
        private readonly deleteRemindersUseCase: DeleteReminders
    ) {}

    getDeclarations(): AiToolDeclaration[] {
        const defs: { name: string, description: string, schema: z.ZodTypeAny }[] = [
            {
                name: 'searchMedications',
                description: 'Search the authenticated user medication inventory by name.',
                schema: searchMedicationsSchema,
            },
            {
                name: 'getMedicationDetails',
                description: 'Get details for a specific medication by medicationId.',
                schema: getMedicationDetailsSchema,
            },
            {
                name: 'getInventory',
                description: 'List medications in the authenticated user inventory.',
                schema: getInventorySchema,
            },
            {
                name: 'getExpiringMedications',
                description: 'List medications expiring within the given number of days.',
                schema: getExpiringMedicationsSchema,
            },
            {
                name: 'getReminders',
                description: 'List reminders for the authenticated user, optionally filtered by status.',
                schema: getRemindersSchema,
            },
            {
                name: 'addMedication',
                description: 'Propose adding a new medication. Requires complete YYYY-MM-DD expiryDate, numberOfBoxes, and unitsPerBox.',
                schema: addMedicationSchema,
            },
            {
                name: 'updateMedication',
                description: 'Propose updating fields on an existing medication.',
                schema: updateMedicationSchema,
            },
            {
                name: 'deleteMedication',
                description: 'Propose deleting one or more medications by medicationIds.',
                schema: deleteMedicationSchema,
            },
            {
                name: 'updateMedicationQuantity',
                description: 'Propose incrementing or decrementing medication quantity by deltaBoxes or deltaUnits.',
                schema: updateMedicationQuantitySchema,
            },
            {
                name: 'createReminder',
                description: 'Propose creating a reminder for an existing medicationId at a specific date and time.',
                schema: createReminderSchema,
            },
            {
                name: 'updateReminder',
                description: 'Propose updating a reminder scheduledTime or status.',
                schema: updateReminderSchema,
            },
            {
                name: 'deleteReminder',
                description: 'Propose deleting one or more reminders by reminderIds.',
                schema: deleteReminderSchema,
            },
        ]

        return defs.map((d) => ({
            name: d.name,
            description: d.description,
            parametersJsonSchema: this.sanitizeJsonSchema(
                z.toJSONSchema(d.schema) as Record<string, unknown>
            ),
        }))
    }

    private sanitizeJsonSchema(node: Record<string, unknown>): Record<string, unknown> {
        const cleaned: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(node)) {
            if (key === '$schema' || key === 'additionalProperties') continue
            if (Array.isArray(value)) {
                cleaned[key] = value.map((item) =>
                    item && typeof item === 'object' && !Array.isArray(item) ?
                        this.sanitizeJsonSchema(item as Record<string, unknown>) :
                        item
                )
            } else if (value && typeof value === 'object') {
                cleaned[key] = this.sanitizeJsonSchema(value as Record<string, unknown>)
            } else {
                cleaned[key] = value
            }
        }
        return cleaned
    }

    isReadTool(name: string): boolean {
        return READ_TOOLS.has(name)
    }

    isWriteTool(name: string): name is AssistantWriteActionType {
        return WRITE_TOOLS.has(name as AssistantWriteActionType)
    }

    async executeReadTool(
        name: string,
        rawArgs: Record<string, unknown>,
        auth: AuthData
    ): Promise<Record<string, unknown>> {
        if (name === 'searchMedications') {
            const parsed = this.parseArgs(searchMedicationsSchema, rawArgs)
            const meds = await this.medicationRepo.list(auth)
            const q = parsed.query.toLowerCase()
            const matched = meds.filter((m) => m.name.toLowerCase().includes(q))
            return this.projectMedications(matched)
        }

        if (name === 'getMedicationDetails') {
            const parsed = this.parseArgs(getMedicationDetailsSchema, rawArgs)
            const med = await this.medicationRepo.get(parsed.medicationId, auth)
            if (!med) {
                return { found: false }
            }
            return {
                found: true,
                medication: {
                    medicationId: med.medicationId,
                    name: med.name,
                    quantity: med.quantity,
                    numberOfBoxes: med.numberOfBoxes,
                    unitsPerBox: med.unitsPerBox ?? null,
                    unit: med.unit ?? 'pills',
                    expiryDate: med.expiryDate instanceof Date ? med.expiryDate.toISOString().split('T')[0] : med.expiryDate,
                    status: med.status,
                    bareCode: med.bareCode,
                },
            }
        }

        if (name === 'getInventory') {
            const parsed = this.parseArgs(getInventorySchema, rawArgs)
            const meds = await this.medicationRepo.list(auth)
            const filtered = parsed.includeExpired ? meds : meds.filter((m) => m.status !== 'expired' && m.status !== 'disabled')
            return this.projectMedications(filtered)
        }

        if (name === 'getExpiringMedications') {
            const parsed = this.parseArgs(getExpiringMedicationsSchema, rawArgs)
            const meds = await this.medicationRepo.list(auth)
            const now = Date.now()
            const cutoff = now + parsed.withinDays * 24 * 60 * 60 * 1000
            const expiring = meds.filter((m) => {
                const t = m.expiryDate instanceof Date ? m.expiryDate.getTime() : new Date(m.expiryDate).getTime()
                return !Number.isNaN(t) && t >= now && t <= cutoff
            })
            return this.projectMedications(expiring)
        }

        if (name === 'getReminders') {
            const parsed = this.parseArgs(getRemindersSchema, rawArgs)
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

        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown read tool: ${name}`)
    }

    async prepareWritePreview(
        name: AssistantWriteActionType,
        rawArgs: Record<string, unknown>,
        auth: AuthData,
        locale: AssistantLocale
    ): Promise<AssistantActionPreview> {
        const expiresAt = Date.now() + CONFIRMATION_TTL_MS

        if (name === 'addMedication') {
            const args = this.parseArgs(addMedicationSchema, rawArgs)
            const summary = locale === 'fr' ?
                `Ajouter ${args.numberOfBoxes} boîte(s) de ${args.name} (${args.unitsPerBox} unités/boîte, exp. ${args.expiryDate})` :
                `Add ${args.numberOfBoxes} box(es) of ${args.name} (${args.unitsPerBox} units/box, exp. ${args.expiryDate})`
            return { actionType: name, summary, args, status: 'pending', expiresAt }
        }

        if (name === 'updateMedication') {
            const args = this.parseArgs(updateMedicationSchema, rawArgs)
            const med = await this.requireOwnedMedication(args.medicationId, auth)
            const summary = locale === 'fr' ?
                `Mettre à jour ${med.name}` :
                `Update ${med.name}`
            return {
                actionType: name,
                summary,
                args,
                targetIds: [med.medicationId],
                preconditions: [this.medPrecondition(med)],
                status: 'pending',
                expiresAt,
            }
        }

        if (name === 'deleteMedication') {
            const args = this.parseArgs(deleteMedicationSchema, rawArgs)
            const meds = await Promise.all(args.medicationIds.map((id) => this.requireOwnedMedication(id, auth)))
            const names = meds.map((m) => m.name).join(', ')
            const summary = locale === 'fr' ?
                `Supprimer ${meds.length} médicament(s) : ${names}` :
                `Delete ${meds.length} medication(s): ${names}`
            return {
                actionType: name,
                summary,
                args,
                targetIds: meds.map((m) => m.medicationId),
                preconditions: meds.map((m) => this.medPrecondition(m)),
                status: 'pending',
                expiresAt,
            }
        }

        if (name === 'updateMedicationQuantity') {
            const args = this.parseArgs(updateMedicationQuantitySchema, rawArgs)
            if (args.deltaBoxes === undefined && args.deltaUnits === undefined) {
                throw new ToolValidationError('MISSING_DELTA', 'Either deltaBoxes or deltaUnits is required.')
            }
            const med = await this.requireOwnedMedication(args.medicationId, auth)
            const summary = locale === 'fr' ?
                `Ajuster le stock de ${med.name}` :
                `Adjust stock for ${med.name}`
            return {
                actionType: name,
                summary,
                args,
                targetIds: [med.medicationId],
                preconditions: [this.medPrecondition(med)],
                status: 'pending',
                expiresAt,
            }
        }

        if (name === 'createReminder') {
            const args = this.parseArgs(createReminderSchema, rawArgs)
            const med = await this.requireOwnedMedication(args.medicationId, auth)
            const summary = locale === 'fr' ?
                `Créer un rappel pour ${med.name} (${args.scheduledTime})` :
                `Create reminder for ${med.name} (${args.scheduledTime})`
            return {
                actionType: name,
                summary,
                args,
                targetIds: [med.medicationId],
                preconditions: [this.medPrecondition(med)],
                status: 'pending',
                expiresAt,
            }
        }

        if (name === 'updateReminder') {
            const args = this.parseArgs(updateReminderSchema, rawArgs)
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
            const args = this.parseArgs(deleteReminderSchema, rawArgs)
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

        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown write tool: ${name}`)
    }

    async executeConfirmedWrite(
        preview: AssistantActionPreview,
        auth: AuthData
    ): Promise<Record<string, unknown>> {
        const { actionType, args, preconditions } = preview

        if (actionType === 'addMedication') {
            const parsed = this.parseArgs(addMedicationSchema, args)
            const medicationId = `${auth.uid}_${Date.now()}`
            const expiryDate = new Date(parsed.expiryDate)
            const medication: Medication = {
                medicationId,
                uid: auth.uid,
                bareCode: '',
                name: parsed.name,
                expiryDate,
                status: expiryDate.getTime() < Date.now() ? 'expired' : 'valid',
                quantity: parsed.numberOfBoxes * parsed.unitsPerBox,
                unitsPerBox: parsed.unitsPerBox,
                numberOfBoxes: parsed.numberOfBoxes,
                unit: parsed.unit ?? 'pills',
                image: '',
                email: (auth.token as any)?.email ?? '',
                createdAt: new Date(),
                updatedAt: new Date(),
            }
            await this.medicationRepo.create(medication, auth)
            return { medicationId, name: medication.name, quantity: medication.quantity }
        }

        if (actionType === 'updateMedication') {
            const parsed = this.parseArgs(updateMedicationSchema, args)
            const med = await this.requireOwnedMedication(parsed.medicationId, auth)
            this.assertMedPrecondition(med, preconditions?.[0])

            if (parsed.name !== undefined) await this.medicationRepo.update(med, auth, 'name', parsed.name)
            if (parsed.expiryDate !== undefined) await this.medicationRepo.update(med, auth, 'expiryDate', new Date(parsed.expiryDate))
            if (parsed.numberOfBoxes !== undefined) await this.medicationRepo.update(med, auth, 'numberOfBoxes', parsed.numberOfBoxes)
            if (parsed.unitsPerBox !== undefined) await this.medicationRepo.update(med, auth, 'unitsPerBox', parsed.unitsPerBox)
            return { medicationId: med.medicationId, updated: true }
        }

        if (actionType === 'deleteMedication') {
            const parsed = this.parseArgs(deleteMedicationSchema, args)
            const meds = await Promise.all(parsed.medicationIds.map((id) => this.requireOwnedMedication(id, auth)))
            meds.forEach((m, idx) => this.assertMedPrecondition(m, preconditions?.[idx]))
            await Promise.all(meds.map((m) => this.medicationRepo.delete(m, auth)))
            return { deletedIds: parsed.medicationIds }
        }

        if (actionType === 'updateMedicationQuantity') {
            const parsed = this.parseArgs(updateMedicationQuantitySchema, args)
            const med = await this.requireOwnedMedication(parsed.medicationId, auth)
            this.assertMedPrecondition(med, preconditions?.[0])

            const delta = (parsed.deltaUnits ?? 0) + ((parsed.deltaBoxes ?? 0) * (med.unitsPerBox ?? 1))
            if (delta > 0) {
                await this.medicationRepo.increment(med, auth, delta)
            } else if (delta < 0) {
                await this.medicationRepo.decrement(med, auth, Math.abs(delta))
            }
            return { medicationId: med.medicationId, deltaApplied: delta }
        }

        if (actionType === 'createReminder') {
            const parsed = this.parseArgs(createReminderSchema, args)
            const med = await this.requireOwnedMedication(parsed.medicationId, auth)
            this.assertMedPrecondition(med, preconditions?.[0])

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
            const parsed = this.parseArgs(updateReminderSchema, args)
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
            const parsed = this.parseArgs(deleteReminderSchema, args)
            await Promise.all(parsed.reminderIds.map((id) => this.requireOwnedReminder(id, auth.uid)))
            await this.deleteRemindersUseCase.execute(parsed.reminderIds, auth.uid)
            return { deletedIds: parsed.reminderIds }
        }

        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown write tool: ${actionType}`)
    }

    private parseArgs<T>(schema: z.ZodType<T>, rawArgs: Record<string, unknown>): T {
        const res = schema.safeParse(rawArgs)
        if (!res.success) {
            const firstIssue = res.error.issues[0]
            throw new ToolValidationError(firstIssue?.code ?? 'invalid_type', firstIssue?.message ?? 'Invalid tool arguments')
        }
        return res.data
    }

    private projectMedications(meds: Medication[]): Record<string, unknown> {
        const sliced = meds.slice(0, MAX_READ_ITEMS)
        return {
            medications: sliced.map((m) => ({
                medicationId: m.medicationId,
                name: m.name,
                quantity: m.quantity,
                numberOfBoxes: m.numberOfBoxes,
                unit: m.unit ?? 'pills',
                expiryDate: m.expiryDate instanceof Date ? m.expiryDate.toISOString().split('T')[0] : m.expiryDate,
                status: m.status,
            })),
            totalCount: meds.length,
            truncated: meds.length > MAX_READ_ITEMS,
        }
    }

    private medPrecondition(med: Medication): ActionPrecondition {
        const rawUpdated = med.updatedAt as any
        let updatedAtStr: string | undefined
        if (rawUpdated instanceof Date) {
            updatedAtStr = rawUpdated.toISOString()
        } else if (rawUpdated && typeof rawUpdated.toDate === 'function') {
            updatedAtStr = rawUpdated.toDate().toISOString()
        }
        return {
            targetId: med.medicationId,
            exists: true,
            ...(updatedAtStr ? { updatedAt: updatedAtStr } : {}),
        }
    }

    private assertMedPrecondition(med: Medication, precondition?: ActionPrecondition): void {
        if (!precondition?.updatedAt) return
        const rawUpdated = med.updatedAt as any
        let currentUpdated: string | undefined
        if (rawUpdated instanceof Date) {
            currentUpdated = rawUpdated.toISOString()
        } else if (rawUpdated && typeof rawUpdated.toDate === 'function') {
            currentUpdated = rawUpdated.toDate().toISOString()
        }
        if (currentUpdated && currentUpdated !== precondition.updatedAt) {
            throw new ToolConflictError('Medication was modified after the action was proposed.')
        }
    }

    private async requireOwnedMedication(medicationId: string, auth: AuthData): Promise<Medication> {
        const med = await this.medicationRepo.get(medicationId, auth)
        if (!med) {
            throw new ToolConflictError('Medication not found.')
        }
        return med
    }

    private async requireOwnedReminder(reminderId: string, uid: string): Promise<Reminder> {
        const reminder = await this.reminderRepo.getById(reminderId)
        if (!reminder || reminder.userId !== uid) {
            throw new ToolConflictError('Reminder not found or unauthorized.')
        }
        return reminder
    }
}
