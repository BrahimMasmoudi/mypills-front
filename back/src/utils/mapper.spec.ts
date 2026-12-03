import { toMedicationDto, parseMedicationPresentation } from './mapper'
import { MedicamentResponse } from '../types/medicationApi'

describe('Mapper Utils', () => {
    const baseResponse: MedicamentResponse = {
        cis: 12345678,
        elementPharmaceutique: 'Test Element',
        formePharmaceutique: 'Tablet',
        voiesAdministration: ['Orale'],
        statusAutorisation: 'Authorized',
        typeProcedure: 'Procedure',
        etatComercialisation: 'Marketed',
        dateAMM: '2023-01-01',
        titulaire: 'Pharma Corp',
        surveillanceRenforcee: 'Non',
        composition: [],
        generiques: [],
        presentation: [],
        conditions: [],
    }

    describe('toMedicationDto', () => {
        it('should map basic fields correctly', () => {
            const result = toMedicationDto(baseResponse)
            expect(result.form).toBe('Tablet')
            expect(result.company).toBe('Pharma Corp')
            expect(result.enhancedSurveillance).toBe(false)
        })

        it('should map enhanced surveillance correctly when "Oui"', () => {
            const response = { ...baseResponse, surveillanceRenforcee: 'Oui' }
            const result = toMedicationDto(response)
            expect(result.enhancedSurveillance).toBe(true)
        })

        it('should preserve null price when presentation prix is null and numeric price when valid', () => {
            const response: MedicamentResponse = {
                ...baseResponse,
                presentation: [
                    {
                        cis: 1, cip7: 1, libelle: 'Boîte de 8 comprimés',
                        statusAdministratif: '', etatComercialisation: '', dateDeclaration: '',
                        cip13: 3400935955838, agreement: '', tauxRemboursement: '65 %', prix: null,
                    },
                    {
                        cis: 1, cip7: 2, libelle: 'Boîte de 16 comprimés',
                        statusAdministratif: '', etatComercialisation: '', dateDeclaration: '',
                        cip13: 3400935955999, agreement: '', tauxRemboursement: '65 %', prix: 2.18,
                    },
                ],
            }
            const result = toMedicationDto(response)
            expect(result.presentations[0].price).toBeNull()
            expect(result.presentations[1].price).toBe(2.18)
        })
    })

    describe('parseMedicationUnit (via toMedicationDto quantity)', () => {
        const createResponseWithLabel = (label?: string): MedicamentResponse => ({
            ...baseResponse,
            presentation: label ? [{
                cis: 1, cip7: 1, libelle: label,
                statusAdministratif: '', etatComercialisation: '', dateDeclaration: '',
                cip13: 1, agreement: '', tauxRemboursement: '', prix: 0,
            }] : [],
        })

        it('should parse standard format "30 comprimés"', () => {
            const response = createResponseWithLabel('Boîte de 30 comprimés')
            expect(toMedicationDto(response).quantity).toBe(30)
        })

        it('should parse edge case "B/24 sachets/10 ml"', () => {
            const response = createResponseWithLabel('B/24 sachets/10 ml')
            expect(toMedicationDto(response).quantity).toBe(24)
        })

        it('should parse singular unit "1 unidose"', () => {
            const response = createResponseWithLabel('1 unidose')
            expect(toMedicationDto(response).quantity).toBe(1)
        })

        it('should parse plural units "10 gélules"', () => {
            const response = createResponseWithLabel('10 gélules')
            expect(toMedicationDto(response).quantity).toBe(10)
        })

        it('should handle no space between number and unit "24sachets"', () => {
            const response = createResponseWithLabel('24sachets')
            expect(toMedicationDto(response).quantity).toBe(24)
        })

        it('should default to 1 if no match found', () => {
            const response = createResponseWithLabel('Boîte de rien')
            expect(toMedicationDto(response).quantity).toBe(1)
        })

        it('should default to 1 if label is undefined', () => {
            const response = createResponseWithLabel(undefined)
            expect(toMedicationDto(response).quantity).toBe(1)
        })

        it('should parse case insensitive "30 CAPSULES"', () => {
            const response = createResponseWithLabel('30 CAPSULES')
            expect(toMedicationDto(response).quantity).toBe(30)
            expect(toMedicationDto(response).unit).toBe('pills')
        })
    })

    describe('parseMedicationPresentation (liquid & ml edge cases)', () => {
        it('treats "10 ampoules de 10 ml" as discrete pills instead of ml', () => {
            expect(parseMedicationPresentation('10 ampoules de 10 ml', 'solution buvable')).toEqual({
                unit: 'pills',
                quantity: 10,
            })
        })

        it('parses "FL/60ML" and bottle labels in ml, cl, l, and multi-bottle packs', () => {
            expect(parseMedicationPresentation('FL/60ML', 'sirop')).toEqual({ unit: 'ml', quantity: 60 })
            expect(parseMedicationPresentation('1 flacon de 150 ml', 'sirop')).toEqual({ unit: 'ml', quantity: 150 })
            expect(parseMedicationPresentation('2 flacons de 100 ml', 'solution buvable')).toEqual({ unit: 'ml', quantity: 200 })
            expect(parseMedicationPresentation('Flacon de 15 cl', 'sirop')).toEqual({ unit: 'ml', quantity: 150 })
            expect(parseMedicationPresentation('Flacon de 0,5 l', 'solution')).toEqual({ unit: 'ml', quantity: 500 })
            expect(parseMedicationPresentation('Flacon de 12,5 ml', 'gouttes buvables')).toEqual({ unit: 'ml', quantity: 13 })
        })

        it('returns unit "ml" and quantity 1 for bulk liquid form with unparseable volume', () => {
            expect(parseMedicationPresentation('1 flacon', 'sirop')).toEqual({
                unit: 'ml',
                quantity: 1,
            })
        })

        it('ignores concentrations like "BALKATRIN 240 MG/5ml" in medication name or dosage', () => {
            const dto = toMedicationDto({
                ...baseResponse,
                elementPharmaceutique: 'BALKATRIN 240 MG/5ml',
                formePharmaceutique: 'suspension buvable',
                composition: [{
                    cis: 1,
                    elementPharmaceutique: 'BALKATRIN',
                    codeSubstance: 1,
                    denominationSubstance: 'X',
                    dosage: '240 MG/5ml',
                    referenceDosage: '5 ml',
                    natureComposant: 'SA',
                }],
                presentation: [{
                    cis: 1,
                    cip7: 1,
                    libelle: 'FL/60ML',
                    statusAdministratif: '',
                    etatComercialisation: '',
                    dateDeclaration: '',
                    cip13: 1,
                    agreement: '',
                    tauxRemboursement: '',
                    prix: null,
                }],
            })
            expect(dto.unit).toBe('ml')
            expect(dto.quantity).toBe(60)
        })
    })
})
