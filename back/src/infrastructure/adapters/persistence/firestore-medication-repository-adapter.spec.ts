import { FirestoreMedicationRepositoryAdapter } from './firestore-medication-repository-adapter'
import { Medication } from '../../../domain/entities/medication'
import { FieldValue } from 'firebase-admin/firestore'
import { FirestoreConnector } from '../connectors/firestore-connector'
import { AuthData } from 'firebase-functions/v2/tasks'

jest.mock('firebase-admin/firestore', () => {
    const original = jest.requireActual('firebase-admin/firestore')
    return {
        ...original,
        FieldValue: {
            increment: jest.fn((val: number) => ({ type: 'increment', value: val })),
        },
    }
})

describe('FirestoreMedicationRepositoryAdapter', () => {
    let mockConnector: jest.Mocked<FirestoreConnector>
    let mockCollection: any
    let mockDoc: jest.Mock
    let mockSet: jest.Mock
    let mockUpdate: jest.Mock
    let mockDelete: jest.Mock
    let mockGet: jest.Mock
    let mockQueryBuilder: any
    let mockBatch: any
    let mockFirestore: any
    let adapter: FirestoreMedicationRepositoryAdapter

    // Fake Auth Data
    const fakeAuth = { uid: 'user-456' } as AuthData

    beforeEach(() => {
        jest.clearAllMocks()

        mockSet = jest.fn().mockResolvedValue(undefined)
        mockUpdate = jest.fn().mockResolvedValue(undefined)
        mockDelete = jest.fn().mockResolvedValue(undefined)

        // Mocking the .get() for the "ownership check" inside getSecureDocRef
        mockGet = jest.fn().mockResolvedValue({
            exists: true,
            data: () => ({ uid: 'user-456' }), // Matches fakeAuth.uid
            ref: { update: mockUpdate, delete: mockDelete },
        })

        mockDoc = jest.fn().mockReturnValue({
            set: mockSet,
            update: mockUpdate,
            delete: mockDelete,
            get: mockGet,
        })

        mockQueryBuilder = {
            where: jest.fn().mockReturnThis(),
            limit: jest.fn().mockReturnThis(),
            get: mockGet,
        }

        mockCollection = {
            doc: mockDoc,
            where: jest.fn().mockReturnValue(mockQueryBuilder),
        }

        mockBatch = {
            update: jest.fn().mockReturnThis(),
            commit: jest.fn().mockResolvedValue(undefined),
        }

        mockFirestore = {
            batch: jest.fn().mockReturnValue(mockBatch),
            runTransaction: jest.fn(async (fn: any) => fn({
                get: mockGet,
                update: mockUpdate,
            })),
        }

        mockConnector = {
            collection: jest.fn().mockReturnValue(mockCollection),
            firestore: mockFirestore,
        } as unknown as any

        adapter = new FirestoreMedicationRepositoryAdapter(mockConnector)
    })

    const createFakeMedication = (overrides?: Partial<Medication>): Medication => ({
        medicationId: 'med-123',
        uid: 'user-456',
        bareCode: '3400930000000',
        name: 'Doliprane',
        expiryDate: new Date('2025-12-31'),
        status: 'valid',
        quantity: 10,
        image: 'https://example.com/image.png',
        email: 'test@example.com',
        updatedAt: new Date(),
        createdAt: new Date(),
        unitsPerBox: 10,
        numberOfBoxes: 1,
        ...overrides,
    })

    describe('create', () => {
        it('should call firestore with userId from auth', async () => {
            const medication = createFakeMedication()
            await adapter.create(medication, fakeAuth)
            expect(mockDoc).toHaveBeenCalledWith(medication.medicationId)
            expect(mockSet).toHaveBeenCalledWith(
                {
                    ...medication,
                    uid: fakeAuth.uid,
                    createdAt: expect.any(Date),
                    updatedAt: expect.any(Date),
                },
                { merge: false }
            )
        })
    })

    describe('increment/decrement', () => {
        it('should increment quantity if ownership is valid', async () => {
            const medication = createFakeMedication()
            await adapter.increment(medication, fakeAuth)
            expect(mockGet).toHaveBeenCalled()
            expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
                quantity: FieldValue.increment(1),
            }))
        })

        it('should throw error if user does not own document', async () => {
            // Change ownership to someone else
            mockGet.mockResolvedValueOnce({
                exists: true,
                data: () => ({ uid: 'wrong-user' }),
            })
            const medication = createFakeMedication()
            await expect(adapter.increment(medication, fakeAuth))
                .rejects.toThrow('You do not own this medication.')
        })

        it('should decrement atomically and clamp quantity at 0', async () => {
            mockGet.mockResolvedValueOnce({
                exists: true,
                data: () => ({ uid: 'user-456', quantity: 3 }),
            })
            const medication = createFakeMedication({ quantity: 3, unit: 'ml' })
            const res = await adapter.decrement(medication, fakeAuth, 5)
            expect(res).toEqual({ previousQuantity: 3, newQuantity: 0 })
            expect(mockUpdate).toHaveBeenCalledWith(
                expect.any(Object),
                expect.objectContaining({ quantity: 0 })
            )
        })

        it('should reject non-positive increment or decrement amounts', async () => {
            const medication = createFakeMedication()
            await expect(adapter.increment(medication, fakeAuth, 0)).rejects.toThrow('Increment amount must be a positive finite number.')
            await expect(adapter.decrement(medication, fakeAuth, -2)).rejects.toThrow('Decrement amount must be a positive finite number.')
        })

        it('should reject mutations when medication status is disabled', async () => {
            mockGet.mockResolvedValue({
                exists: true,
                data: () => ({ uid: 'user-456', status: 'disabled', quantity: 5 }),
            })
            const medication = createFakeMedication({ status: 'disabled' })
            await expect(adapter.increment(medication, fakeAuth, 1)).rejects.toThrow('Cannot modify a deleted medication.')
            await expect(adapter.decrement(medication, fakeAuth, 1)).rejects.toThrow('Cannot modify a deleted medication.')
            await expect(adapter.update(medication, fakeAuth, 'name', 'New')).rejects.toThrow('Cannot modify a deleted medication.')
        })
    })

    describe('delete & list', () => {
        it('soft-deletes medication by setting status to disabled and deletedAt', async () => {
            const medication = createFakeMedication()
            await adapter.delete(medication, fakeAuth)

            expect(mockUpdate).toHaveBeenCalledWith({
                status: 'disabled',
                deletedAt: expect.any(Date),
                updatedAt: expect.any(Date),
            })
            expect(mockDelete).not.toHaveBeenCalled()
        })

        it('filters active list to valid and expired statuses', async () => {
            mockGet.mockResolvedValueOnce({
                docs: [{ data: () => createFakeMedication() }],
            })

            const list = await adapter.list(fakeAuth)
            expect(mockCollection.where).toHaveBeenCalledWith('uid', '==', fakeAuth.uid)
            expect(mockQueryBuilder.where).toHaveBeenCalledWith('status', 'in', ['valid', 'expired'])
            expect(list).toHaveLength(1)
        })
    })

    describe('setExpiredStatus', () => {
        it('should filter by userId and only expire valid medications', async () => {
            const ids = ['med-1', 'med-2', 'med-3']

            // Mocking query result for the batch update
            mockGet.mockResolvedValueOnce({
                empty: false,
                size: 3,
                docs: [
                    { ref: { id: 'med-1' }, data: () => ({ status: 'valid' }) },
                    { ref: { id: 'med-2' }, data: () => ({ status: 'disabled' }) },
                    { ref: { id: 'med-3' }, data: () => ({ status: 'valid' }) },
                ],
            })

            const result = await adapter.setExpiredStatus(ids, fakeAuth)

            expect(mockCollection.where).toHaveBeenCalledWith('uid', '==', fakeAuth.uid)
            expect(mockBatch.update).toHaveBeenCalledTimes(2)
            expect(mockBatch.update).toHaveBeenCalledWith(
                { id: 'med-1' },
                expect.objectContaining({ status: 'expired' })
            )
            expect(result.updated).toBe(2)
        })
    })

    describe('fetchTunisianMedications', () => {
        it('should map search results correctly', async () => {
            mockGet.mockResolvedValueOnce({
                docs: [{ id: 'tun-1', data: () => ({ name: 'Doliprane' }) }],
            })

            const result = await adapter.fetchTunisianMedications('Doli')
            expect(result[0]).toEqual({ id: 'tun-1', name: 'Doliprane' })
        })
        it('should enrich Tunisian medications with parsed ml unit and quantity when unit is absent', async () => {
            mockGet.mockResolvedValueOnce({
                docs: [{
                    id: 'tun-2',
                    data: () => ({
                        name: 'SIROP TEST',
                        cis: '123',
                        details: {
                            form: 'sirop',
                            presentations: [{ label: 'FL/60ML', barcode13: 1, refundRate: '', price: null }],
                            quantity: 1,
                        },
                    }),
                }],
            })

            const result = await adapter.fetchTunisianMedications('SIR')
            expect(result[0].details.unit).toBe('ml')
            expect(result[0].details.quantity).toBe(60)
        })
    })
})
