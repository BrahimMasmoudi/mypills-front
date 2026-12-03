export type MedicationUnit = 'pills' | 'ml'

export type MedicationStatus = 'valid' | 'expired' | 'disabled'

export type Medication = {
    medicationId: string
    uid: string
    bareCode: string
    name: string
    expiryDate: Date
    status: MedicationStatus
    deletedAt?: Date
    quantity: number
    unitsPerBox?: number
    numberOfBoxes: number
    unit?: MedicationUnit
    image: string
    email: string
    details?: MedicationDetails
    createdAt: Date
    updatedAt: Date
}

export type MedicationDetails = {
    form: string
    administrationRoutes: string[]
    authStatus: string
    procedureType: string
    marketingStatus: string
    approvalDate: string
    company: string
    enhancedSurveillance: boolean
    ingredients: {
        substance: string
        dosage: string
        reference: string
    }[]
    presentations: {
        label: string
        barcode13: number
        refundRate: string
        price: number | null
    }[]
    quantity: number
    unit?: MedicationUnit
}
