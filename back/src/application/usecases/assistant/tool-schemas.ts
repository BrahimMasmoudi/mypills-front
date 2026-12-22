import { z } from 'zod'
import { AiToolDeclaration } from '../../../domain/gateway/assistant-ai-gateway'

export const MAX_READ_ITEMS = 25
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000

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

export function parseToolArgs<T>(schema: z.ZodType<T>, rawArgs: Record<string, unknown>): T {
    const res = schema.safeParse(rawArgs)
    if (!res.success) {
        const firstIssue = res.error.issues[0]
        throw new ToolValidationError(firstIssue?.code ?? 'invalid_type', firstIssue?.message ?? 'Invalid tool arguments')
    }
    return res.data
}

function sanitizeJsonSchema(node: Record<string, unknown>): Record<string, unknown> {
    const cleaned: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(node)) {
        if (key === '$schema' || key === 'additionalProperties') continue
        if (Array.isArray(value)) {
            cleaned[key] = value.map((item) =>
                item && typeof item === 'object' && !Array.isArray(item) ?
                    sanitizeJsonSchema(item as Record<string, unknown>) :
                    item
            )
        } else if (value && typeof value === 'object') {
            cleaned[key] = sanitizeJsonSchema(value as Record<string, unknown>)
        } else {
            cleaned[key] = value
        }
    }
    return cleaned
}

export function buildToolDeclarations(): AiToolDeclaration[] {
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
        parametersJsonSchema: sanitizeJsonSchema(z.toJSONSchema(d.schema) as Record<string, unknown>),
    }))
}
