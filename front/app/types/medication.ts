import type { MedicationDetails } from '~/types/api'

export type MedicationUnit = 'pills' | 'ml'

export type MedicationStatus = 'valid' | 'expired' | 'disabled'

export type MedicationForm = 
  | 'comprimé' 
  | 'gélule' 
  | 'sachet' 
  | 'dose' 
  | 'pastille' 
  | 'pilule' 
  | 'ampoule' 
  | 'suspension' 
  | 'unidose' 
  | 'aérosol' 
  | 'spray' 
  | 'patch' 
  | 'crème' 
  | 'pommade' 
  | 'gel' 
  | 'liquide' 
  | 'suppositoire' 
  | 'ovule' 
  | 'gouttes' 
  | 'inhalateur' 
  | 'autoinjecteur' 
  | 'seringue' 
  | 'compresse' 
  | 'pansement' 
  | 'bande' 
  | 'coton'
  | 'sirop'
  | 'solution'
  | 'collutoire'
  | 'collyre'

export const VALID_FORMS: MedicationForm[] = [
    'comprimé',
    'gélule',
    'sachet',
    'dose',
    'pastille',
    'pilule',
    'ampoule',
    'suspension',
    'unidose',
    'aérosol',
    'spray',
    'patch',
    'crème',
    'pommade',
    'gel',
    'liquide',
    'suppositoire',
    'ovule',
    'gouttes',
    'inhalateur',
    'autoinjecteur',
    'seringue',
    'compresse',
    'pansement',
    'bande',
    'coton',
    'sirop',
    'solution',
    'collutoire',
    'collyre'
]


export type Medication = {
    medicationId: string
    uid: string
    bareCode: string
    name: string
    expiryDate: Date
    status: MedicationStatus
    deletedAt?: Date
    quantity: number
    unitsPerBox: number
    numberOfBoxes: number
    unit?: MedicationUnit
    image: string
    email: string
    details?: MedicationDetails
    createdAt: Date
    updatedAt: Date
}

