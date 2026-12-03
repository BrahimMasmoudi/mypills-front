import { MedicamentResponse } from '../types/medicationApi'
import { MedicationDetailDto } from '../types/medicationDto'
import { MedicationUnit } from '../domain/entities/medication'

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')

const asObjectArray = (value: unknown): Record<string, unknown>[] => {
    if (!Array.isArray(value)) return []
    return value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
}

const DISCRETE_CONTAINER_RE = /(\d+)\s*(?:comprimé|gélule|sachet|dose|pastille|pilule|tablette|tablet|capsule|pill|ampoule|unidose|pipette|suppositoire|ovule|patch)(?:\(s\)|s)?/i

const LIQUID_FORM_TOKENS = [
    'sirop',
    'solution buvable',
    'suspension buvable',
    'élixir',
    'gouttes buvables',
    'émulsion buvable',
    'liquide',
]

const VOLUME_RE = /(\d+(?:[.,]\d+)?)\s*(ml|cl|l)\b/i
const BOTTLE_PACK_RE = /(\d+)\s*(?:flacons?|bouteilles?)(?:\(s\))?/i

const isBulkLiquidForm = (form?: string): boolean => {
    if (typeof form !== 'string' || !form.trim()) return false
    const normalized = form.toLowerCase()
    return LIQUID_FORM_TOKENS.some((token) => normalized.includes(token))
}

/**
 * Extracts unit ('pills' | 'ml') and quantity strictly from presentation metadata and pharmaceutical form.
 * Never reads concentration strings embedded in medication names or active-ingredient dosages.
 */
export const parseMedicationPresentation = (
    label?: unknown,
    form?: string
): { unit: MedicationUnit, quantity: number } => {
    const labelStr = typeof label === 'string' ? label : ''

    if (labelStr) {
        const discreteMatch = labelStr.match(DISCRETE_CONTAINER_RE)
        if (discreteMatch?.[1]) {
            const count = parseInt(discreteMatch[1], 10)
            return { unit: 'pills', quantity: Number.isFinite(count) && count > 0 ? count : 1 }
        }

        const volumeMatch = labelStr.match(VOLUME_RE)
        if (volumeMatch?.[1] && volumeMatch[2]) {
            const rawAmount = parseFloat(volumeMatch[1].replace(',', '.'))
            if (Number.isFinite(rawAmount) && rawAmount > 0) {
                const volumeUnit = volumeMatch[2].toLowerCase()
                let volumeMl = rawAmount
                if (volumeUnit === 'cl') volumeMl = rawAmount * 10
                else if (volumeUnit === 'l') volumeMl = rawAmount * 1000

                const packMatch = labelStr.match(BOTTLE_PACK_RE)
                const bottleCount = packMatch?.[1] ? parseInt(packMatch[1], 10) : 1
                const multiplier = Number.isFinite(bottleCount) && bottleCount > 0 ? bottleCount : 1

                const totalMl = Math.max(1, Math.round(volumeMl * multiplier))
                return { unit: 'ml', quantity: totalMl }
            }
        }
    }

    if (isBulkLiquidForm(form)) {
        return { unit: 'ml', quantity: 1 }
    }

    return { unit: 'pills', quantity: 1 }
}

export const toMedicationDto = (data: MedicamentResponse): MedicationDetailDto => {
    const presentations = asObjectArray(data.presentation).map((p) => ({
        label: asString(p.libelle),
        barcode13: typeof p.cip13 === 'number' && Number.isFinite(p.cip13) ? p.cip13 : 0,
        refundRate: asString(p.tauxRemboursement),
        price: typeof p.prix === 'number' && Number.isFinite(p.prix) ? p.prix : null,
    }))

    const form = asString(data.formePharmaceutique)
    const parsed = parseMedicationPresentation(presentations[0]?.label, form)

    return {
        form,
        administrationRoutes: Array.isArray(data.voiesAdministration) ?
            data.voiesAdministration.filter((route): route is string => typeof route === 'string') :
            [],
        authStatus: asString(data.statusAutorisation),
        procedureType: asString(data.typeProcedure),
        marketingStatus: asString(data.etatComercialisation),
        approvalDate: asString(data.dateAMM),
        company: asString(data.titulaire),
        enhancedSurveillance:
            typeof data.surveillanceRenforcee === 'string' &&
            data.surveillanceRenforcee.toLowerCase() === 'oui',
        ingredients: asObjectArray(data.composition).map((c) => ({
            substance: asString(c.denominationSubstance),
            dosage: asString(c.dosage),
            reference: asString(c.referenceDosage),
        })),
        presentations,
        quantity: parsed.quantity,
        unit: parsed.unit,
    }
}
