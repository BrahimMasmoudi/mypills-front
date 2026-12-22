import { AuthData } from 'firebase-functions/v2/tasks'
import { MedicationRepository } from '../../../domain/repositories/medication/medication-repository'
import { Medication } from '../../../domain/entities/medication'
import {
    ActionPrecondition,
    AssistantActionPreview,
    AssistantLocale,
    AssistantWriteActionType,
} from '../../../domain/entities/assistant'
import {
    MAX_READ_ITEMS,
    ToolConflictError,
    ToolValidationError,
    addMedicationSchema,
    deleteMedicationSchema,
    getExpiringMedicationsSchema,
    getInventorySchema,
    getMedicationDetailsSchema,
    parseToolArgs,
    searchMedicationsSchema,
    updateMedicationQuantitySchema,
    updateMedicationSchema,
} from './tool-schemas'

export class MedicationToolHandler {
    constructor(private readonly medicationRepo: MedicationRepository) {}

    async executeRead(
        name: string,
        rawArgs: Record<string, unknown>,
        auth: AuthData
    ): Promise<Record<string, unknown>> {
        if (name === 'searchMedications') {
            const parsed = parseToolArgs(searchMedicationsSchema, rawArgs)
            const meds = await this.medicationRepo.list(auth)
            const q = parsed.query.toLowerCase()
            return this.projectMedications(meds.filter((m) => m.name.toLowerCase().includes(q)))
        }

        if (name === 'getMedicationDetails') {
            const parsed = parseToolArgs(getMedicationDetailsSchema, rawArgs)
            const med = await this.medicationRepo.get(parsed.medicationId, auth)
            if (!med) return { found: false }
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
            const parsed = parseToolArgs(getInventorySchema, rawArgs)
            const meds = await this.medicationRepo.list(auth)
            const filtered = parsed.includeExpired ?
                meds :
                meds.filter((m) => m.status !== 'expired' && m.status !== 'disabled')
            return this.projectMedications(filtered)
        }

        if (name === 'getExpiringMedications') {
            const parsed = parseToolArgs(getExpiringMedicationsSchema, rawArgs)
            const meds = await this.medicationRepo.list(auth)
            const now = Date.now()
            const cutoff = now + parsed.withinDays * 24 * 60 * 60 * 1000
            const expiring = meds.filter((m) => {
                const t = m.expiryDate instanceof Date ? m.expiryDate.getTime() : new Date(m.expiryDate).getTime()
                return !Number.isNaN(t) && t >= now && t <= cutoff
            })
            return this.projectMedications(expiring)
        }

        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown medication read tool: ${name}`)
    }

    async prepareWritePreview(
        name: AssistantWriteActionType,
        rawArgs: Record<string, unknown>,
        auth: AuthData,
        locale: AssistantLocale,
        expiresAt: number
    ): Promise<AssistantActionPreview> {
        if (name === 'addMedication') {
            const args = parseToolArgs(addMedicationSchema, rawArgs)
            const summary = locale === 'fr' ?
                `Ajouter ${args.numberOfBoxes} boîte(s) de ${args.name} (${args.unitsPerBox} unités/boîte, exp. ${args.expiryDate})` :
                `Add ${args.numberOfBoxes} box(es) of ${args.name} (${args.unitsPerBox} units/box, exp. ${args.expiryDate})`
            return { actionType: name, summary, args, status: 'pending', expiresAt }
        }

        if (name === 'updateMedication') {
            const args = parseToolArgs(updateMedicationSchema, rawArgs)
            const med = await this.requireOwnedMedication(args.medicationId, auth)
            const summary = locale === 'fr' ? `Mettre à jour ${med.name}` : `Update ${med.name}`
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
            const args = parseToolArgs(deleteMedicationSchema, rawArgs)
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
            const args = parseToolArgs(updateMedicationQuantitySchema, rawArgs)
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

        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown medication write tool: ${name}`)
    }

    async executeConfirmedWrite(
        preview: AssistantActionPreview,
        auth: AuthData
    ): Promise<Record<string, unknown>> {
        const { actionType, args, preconditions } = preview

        if (actionType === 'addMedication') {
            const parsed = parseToolArgs(addMedicationSchema, args)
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
            const parsed = parseToolArgs(updateMedicationSchema, args)
            const med = await this.requireOwnedMedication(parsed.medicationId, auth)
            this.assertMedPrecondition(med, preconditions?.[0])

            if (parsed.name !== undefined) await this.medicationRepo.update(med, auth, 'name', parsed.name)
            if (parsed.expiryDate !== undefined) await this.medicationRepo.update(med, auth, 'expiryDate', new Date(parsed.expiryDate))
            if (parsed.numberOfBoxes !== undefined) await this.medicationRepo.update(med, auth, 'numberOfBoxes', parsed.numberOfBoxes)
            if (parsed.unitsPerBox !== undefined) await this.medicationRepo.update(med, auth, 'unitsPerBox', parsed.unitsPerBox)
            return { medicationId: med.medicationId, updated: true }
        }

        if (actionType === 'deleteMedication') {
            const parsed = parseToolArgs(deleteMedicationSchema, args)
            const meds = await Promise.all(parsed.medicationIds.map((id) => this.requireOwnedMedication(id, auth)))
            meds.forEach((m, idx) => this.assertMedPrecondition(m, preconditions?.[idx]))
            await Promise.all(meds.map((m) => this.medicationRepo.delete(m, auth)))
            return { deletedIds: parsed.medicationIds }
        }

        if (actionType === 'updateMedicationQuantity') {
            const parsed = parseToolArgs(updateMedicationQuantitySchema, args)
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

        throw new ToolValidationError('UNKNOWN_TOOL', `Unknown medication write tool: ${actionType}`)
    }

    async requireOwnedMedication(medicationId: string, auth: AuthData): Promise<Medication> {
        const med = await this.medicationRepo.get(medicationId, auth)
        if (!med) {
            throw new ToolConflictError('Medication not found.')
        }
        return med
    }

    medPrecondition(med: Medication): ActionPrecondition {
        const updatedAtStr = this.extractIsoTimestamp(med.updatedAt)
        return {
            targetId: med.medicationId,
            exists: true,
            ...(updatedAtStr ? { updatedAt: updatedAtStr } : {}),
        }
    }

    assertMedPrecondition(med: Medication, precondition?: ActionPrecondition): void {
        if (!precondition?.updatedAt) return
        const currentUpdated = this.extractIsoTimestamp(med.updatedAt)
        if (currentUpdated && currentUpdated !== precondition.updatedAt) {
            throw new ToolConflictError('Medication was modified after the action was proposed.')
        }
    }

    private extractIsoTimestamp(raw: unknown): string | undefined {
        if (raw instanceof Date) return raw.toISOString()
        if (raw && typeof (raw as { toDate?: () => Date }).toDate === 'function') {
            return (raw as { toDate: () => Date }).toDate().toISOString()
        }
        return undefined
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
}
