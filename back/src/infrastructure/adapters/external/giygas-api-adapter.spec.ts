import { Dispatcher, MockAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici'
import { logger } from 'firebase-functions/v2'
import { GiygasApiAdapter } from './giygas-api-adapter'
import { ExternalApiError } from './external-api-error'
import { Cis } from '../../../types/cis'

const ORIGIN = 'https://medicaments-api.giygas.dev'
const TEST_CIS = Cis.create('60234100')

describe('GiygasApiAdapter (mocked)', () => {
    let originalDispatcher: Dispatcher
    let mockAgent: MockAgent
    let adapter: GiygasApiAdapter

    beforeAll(() => {
        originalDispatcher = getGlobalDispatcher()
        mockAgent = new MockAgent()
        mockAgent.disableNetConnect()
        setGlobalDispatcher(mockAgent)
    })

    beforeEach(() => {
        adapter = new GiygasApiAdapter(50)
        jest.restoreAllMocks()
    })

    afterAll(async () => {
        setGlobalDispatcher(originalDispatcher)
        await mockAgent.close()
    })

    it('returns parsed response when payload is valid and tolerates extra unknown fields', async () => {
        const payload = {
            cis: 60234100,
            elementPharmaceutique: 'DOLIPRANE 1000 mg, comprimé',
            formePharmaceutique: 'comprimé',
            voiesAdministration: ['orale'],
            statusAutorisation: 'Autorisation active',
            typeProcedure: 'Procédure nationale',
            etatComercialisation: 'Commercialisée',
            dateAMM: '09/07/2002',
            titulaire: 'OPELLA HEALTHCARE FRANCE',
            surveillanceRenforcee: 'Non',
            composition: [],
            generiques: null,
            presentation: [],
            conditions: null,
            unexpectedExtraField: 'ignored-by-adapter',
        }

        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(200, payload, { headers: { 'content-type': 'application/json' } })

        const result = await adapter.fetchDetailsByCis(TEST_CIS)

        expect(result.elementPharmaceutique).toBe('DOLIPRANE 1000 mg, comprimé')
        expect(result.titulaire).toBe('OPELLA HEALTHCARE FRANCE')
    })

    it('succeeds with warning log when secondary collection fields drift from arrays', async () => {
        const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => undefined)
        const payload = {
            cis: 60234100,
            elementPharmaceutique: 'DOLIPRANE 1000 mg, comprimé',
            composition: 'unexpected-string',
            presentation: { broken: true },
        }

        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(200, payload, { headers: { 'content-type': 'application/json' } })

        const result = await adapter.fetchDetailsByCis(TEST_CIS)

        expect(result.elementPharmaceutique).toBe('DOLIPRANE 1000 mg, comprimé')
        expect(warnSpy).toHaveBeenCalledWith(
            'External medication API secondary field schema drift detected',
            expect.objectContaining({
                cis: '60234100',
                driftedFields: ['composition', 'presentation'],
            })
        )
    })

    it('throws ExternalApiError SCHEMA_ERROR when elementPharmaceutique is missing or empty', async () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined)
        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(200, { cis: 60234100, elementPharmaceutique: '   ' }, { headers: { 'content-type': 'application/json' } })

        await expect(adapter.fetchDetailsByCis(TEST_CIS)).rejects.toMatchObject({
            name: 'ExternalApiError',
            errorKind: 'SCHEMA_ERROR',
        })
    })

    it('throws ExternalApiError SCHEMA_ERROR when body is invalid JSON', async () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined)
        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(200, 'not-json{{{', { headers: { 'content-type': 'application/json' } })

        await expect(adapter.fetchDetailsByCis(TEST_CIS)).rejects.toMatchObject({
            name: 'ExternalApiError',
            errorKind: 'SCHEMA_ERROR',
        })
    })

    it('throws NOT_FOUND_IN_DB on HTTP 404', async () => {
        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(404, { error: 'Not Found' }, { headers: { 'content-type': 'application/json' } })

        await expect(adapter.fetchDetailsByCis(TEST_CIS)).rejects.toThrow('NOT_FOUND_IN_DB')
    })

    it('throws ExternalApiError HTTP_ERROR on HTTP 500', async () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined)
        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(500, { error: 'Internal Server Error' }, { headers: { 'content-type': 'application/json' } })

        const promise = adapter.fetchDetailsByCis(TEST_CIS)
        await expect(promise).rejects.toBeInstanceOf(ExternalApiError)
        await expect(promise).rejects.toMatchObject({
            errorKind: 'HTTP_ERROR',
            meta: expect.objectContaining({ httpStatus: 500, cis: '60234100' }),
        })
    })

    it('throws ExternalApiError NETWORK_ERROR on transport failure', async () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined)
        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .replyWithError(new Error('ECONNRESET'))

        await expect(adapter.fetchDetailsByCis(TEST_CIS)).rejects.toMatchObject({
            name: 'ExternalApiError',
            errorKind: 'NETWORK_ERROR',
        })
    })

    it('throws ExternalApiError TIMEOUT when request exceeds configured timeoutMs', async () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined)
        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(200, { elementPharmaceutique: 'Too late' }, { headers: { 'content-type': 'application/json' } })
            .delay(150)

        await expect(adapter.fetchDetailsByCis(TEST_CIS)).rejects.toMatchObject({
            name: 'ExternalApiError',
            errorKind: 'TIMEOUT',
        })
    })

    it('accepts presentation with prix: null on /v1/ and deduplicates warning header logs per instance', async () => {
        const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => undefined)
        const payload = {
            cis: 60234100,
            elementPharmaceutique: 'DOLIPRANE 1000 mg, comprimé',
            composition: [],
            presentation: [{
                cis: 60234100,
                cip7: 3595583,
                libelle: 'plaquette(s) thermoformée(s) PVC aluminium de 8 comprimé(s)',
                statusAdministratif: 'Autorisation active',
                etatComercialisation: 'Déclaration de commercialisation',
                dateDeclaration: '01/01/2020',
                cip13: 3400935955838,
                agreement: 'oui',
                tauxRemboursement: '65 %',
                prix: null,
            }],
        }

        const pool = mockAgent.get(ORIGIN)
        pool.intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(200, payload, {
                headers: {
                    'content-type': 'application/json',
                    'warning': '299 - "Field prix will become null after 2026-12-31"',
                },
            })
        pool.intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(200, payload, {
                headers: {
                    'content-type': 'application/json',
                    'warning': '299 - "Field prix will become null after 2026-12-31"',
                },
            })

        const first = await adapter.fetchDetailsByCis(TEST_CIS)
        const second = await adapter.fetchDetailsByCis(TEST_CIS)

        expect(first.presentation[0].prix).toBeNull()
        expect(second.presentation[0].prix).toBeNull()
        expect(warnSpy).toHaveBeenCalledTimes(1)
        expect(warnSpy).toHaveBeenCalledWith(
            'External medication API deprecation warning',
            expect.objectContaining({
                cis: '60234100',
                status: 200,
                warning: '299 - "Field prix will become null after 2026-12-31"',
            })
        )
    })

    it('throws ExternalApiError RATE_LIMITED without retries on HTTP 429', async () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined)
        const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => undefined)

        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(429, { error: 'Too Many Requests' }, {
                headers: {
                    'content-type': 'application/json',
                    'retry-after': '10',
                    'warning': '299 - "Rate limit notice"',
                },
            })

        const promise = adapter.fetchDetailsByCis(TEST_CIS)
        await expect(promise).rejects.toBeInstanceOf(ExternalApiError)
        await expect(promise).rejects.toMatchObject({
            errorKind: 'RATE_LIMITED',
            meta: expect.objectContaining({
                httpStatus: 429,
                cis: '60234100',
                retryAfter: '10',
            }),
        })
        expect(warnSpy).toHaveBeenCalledTimes(1)
    })

    it('throws ExternalApiError HTTP_ERROR on HTTP 410 Gone', async () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined)
        mockAgent
            .get(ORIGIN)
            .intercept({ path: '/v1/medicaments/60234100', method: 'GET' })
            .reply(410, { error: 'Gone' }, { headers: { 'content-type': 'application/json' } })

        await expect(adapter.fetchDetailsByCis(TEST_CIS)).rejects.toMatchObject({
            name: 'ExternalApiError',
            errorKind: 'HTTP_ERROR',
            meta: expect.objectContaining({ httpStatus: 410, cis: '60234100' }),
        })
    })
})
