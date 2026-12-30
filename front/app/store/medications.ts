import { defineStore } from 'pinia'
import { httpsCallable } from 'firebase/functions'
import type { Medication, MedicationUnit } from '~/types/medication'
import { collection, orderBy, query, where, doc } from 'firebase/firestore'
import { logEvent } from '@firebase/analytics'
import type { GetMedicationDetailsResponse } from '../types/api'
import { useCollection, useDocument, getCurrentUser } from 'vuefire'
import { ref, computed } from 'vue'

export const useMedicationsStore = defineStore('medicationsStore', () => {
    const { $functions, $analytics } = useNuxtApp()
    const firestore = useFirestore()

    /* ------------------------------------------------------------------
     * STATE
     * ------------------------------------------------------------------ */
    const medications = ref<Medication[]>([])
    const lastCreatedMedicationId = ref<string | null>(null)

    // The sourceQuery is the "trigger". useCollection watches this.
    const sourceQuery = ref<any>(null)
    const usageDocSource = ref<any>(null)

    // Setup the collection sync at the top level
    const collectionData = useCollection(() => sourceQuery.value, {
        target: medications,
    })
    
    // Listen to current user's AI usage document
    const { data: aiUsageData } = useDocument(() => usageDocSource.value)

    /* ------------------------------------------------------------------
     * COMPUTED
     * ------------------------------------------------------------------ */
    const isLoading = computed(() => {
        // 1. If we haven't set a query yet, we are in the "pre-init" loading state
        if (!sourceQuery.value) return true
        // 2. Otherwise, return the actual Firestore pending status
        return collectionData.pending.value
    })

    const hasReachedLimit = computed(() => {
        if (!aiUsageData.value) return false
        const today = new Date().toISOString().split('T')[0]
        return aiUsageData.value.lastResetDate === today && aiUsageData.value.currentCount >= 5
    })

    /* ------------------------------------------------------------------
     * HELPERS
     * ------------------------------------------------------------------ */
    const ensureDate = (dateValue: any): Date => {
        if (!dateValue) return new Date(0)
        if (typeof dateValue.toDate === 'function') return dateValue.toDate()
        if (dateValue instanceof Date) return dateValue
        if (dateValue.seconds !== undefined) return new Date(dateValue.seconds * 1000)
        const date = new Date(dateValue)
        return Number.isNaN(date.getTime()) ? new Date(0) : date
    }

    /* ------------------------------------------------------------------
     * FIRESTORE INIT
     * ------------------------------------------------------------------ */
    const initMedications = async () => {
        const user = await getCurrentUser()
        if (!user?.email) return

        // Just updating this ref triggers the useCollection above
        sourceQuery.value = query(
            collection(firestore, 'medications'),
            where('email', '==', user.email),
            where('status', 'in', ['valid', 'expired']),
            orderBy('createdAt', 'desc')
        )
        
        usageDocSource.value = doc(firestore, 'ai_usage', user.uid)
    }

    /* ------------------------------------------------------------------
     * CLOUD FUNCTIONS
     * ------------------------------------------------------------------ */
    const createMedication = async (medication: Medication) => {
        const create = httpsCallable($functions, 'createMedication')
        const result = await create({ medication })
        const createdId = (result.data as { medicationId?: string } | null)?.medicationId ?? medication.medicationId ?? null
        lastCreatedMedicationId.value = createdId
        $analytics && logEvent($analytics, 'create_medication', {
            medication_name: medication.name,
            expiry_date: medication.expiryDate,
        })
        return result
    }

    const clearLastCreatedMedicationId = () => {
        lastCreatedMedicationId.value = null
    }

    const incrementPills = async (medication: Medication, amount: number = 1) => {
        const increase = httpsCallable($functions, 'incrementMedication')
        const result = await increase({ medication, amount })
        $analytics && logEvent($analytics, 'increment_pills', {
            medication_name: medication.name,
            medication_id: medication.medicationId,
            amount
        })
        return result
    }

    const decrementPills = async (medication: Medication, amount: number = 1) => {
        const decrease = httpsCallable($functions, 'decrementMedication')
        const result = await decrease({ medication, amount })
        $analytics && logEvent($analytics, 'decrement_pills', {
            medication_name: medication.name,
            medication_id: medication.medicationId,
            amount
        })
        return result
    }

    const deletePills = async (medication: Medication) => {
        const remove = httpsCallable($functions, 'deleteMedication')
        const result = await remove({ medication })
        $analytics && logEvent($analytics, 'delete_medication', {
            medication_name: medication.name,
            medication_id: medication.medicationId,
        })
        return result
    }

    const updateMedicationName = async (medication: Medication, newName: string) => {
        return updateMedication(medication, 'name', newName)
    }

    const updateMedication = async (medication: Medication, key: string, value: any) => {
        const update = httpsCallable($functions, 'updateMedication')
        const result = await update({
            medication,
            key,
            value,
        })
        $analytics && logEvent($analytics, 'update_medication', {
            medication_id: medication.medicationId,
            key,
            value,
        })
        return result
    }

    /* ------------------------------------------------------------------
     * BUSINESS LOGIC
     * ------------------------------------------------------------------ */
    const checkAndUpdateExpiredMedications = async (list: Medication[]) => {
        const now = new Date()
        const expiredIds = list
            .filter(med => med.status === 'valid' && ensureDate(med.expiryDate) < now)
            .map(med => med.medicationId)

        if (expiredIds.length > 0) {
            const setExpiredStatus = httpsCallable($functions, 'setExpiredStatus')
            await setExpiredStatus({ medicationIds: expiredIds })
        }
    }

    const getMedicationDetails = async (cip13: string): Promise<GetMedicationDetailsResponse | undefined> => {
        try {
            const getDetails = httpsCallable($functions, 'getMedicationDetails')
            const result = await getDetails({ cip13 })
            return (result.data as GetMedicationDetailsResponse) || undefined
        } catch (e: unknown) {
            const errorCode = (e as { code?: string } | null)?.code ?? 'unknown'
            if ($analytics) {
                logEvent($analytics, 'barcode_lookup_failed', { error_code: errorCode })
            }
            throw e
        }
    }

    const getMedicationAdvice = async (symptom: string, language: string): Promise<{ explanation: string; usableMedications: Medication[] }> => {
        const getAdvice = httpsCallable($functions, 'getMedicationAdvice')
        const result = await getAdvice({ symptom, language })
        const data = result.data as { reply: { explanation: string; usableMedications: Medication[] } }
        
        $analytics && logEvent($analytics, 'get_medication_advice', {
            symptom_length: symptom.length,
            language
        })
        
        return data.reply
    }

    const findDuplicateMedication = (
        list: Medication[],
        name: string,
        expiryDate: Date,
        unit: MedicationUnit = 'pills'
    ): Medication | null => {
        const targetMonth = expiryDate.getMonth()
        const targetYear = expiryDate.getFullYear()
        const duplicate = list.find((med) => {
            if (med.status === 'disabled') return false
            const medDate = ensureDate(med.expiryDate)
            return med.name.toLowerCase() === name.toLowerCase() &&
                medDate.getMonth() === targetMonth &&
                medDate.getFullYear() === targetYear &&
                (med.unit ?? 'pills') === unit
        })
        return duplicate || null
    }

    return {
        medications,
        lastCreatedMedicationId,
        clearLastCreatedMedicationId,
        isLoading,
        initMedications,
        createMedication,
        incrementPills,
        decrementPills,
        deletePills,
        updateMedicationName,
        updateMedication,
        checkAndUpdateExpiredMedications,
        getMedicationDetails,
        getMedicationAdvice,
        findDuplicateMedication,
        hasReachedLimit,
    }
})