import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { parseDate } from '~/composables/parseDate'

const mockLocale = ref('en')

vi.mock('vue-i18n', () => ({
    useI18n: () => ({
        locale: mockLocale,
    }),
}))

describe('parseDate', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'))
        mockLocale.value = 'en'
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('parses ISO date strings without throwing', () => {
        expect(parseDate('2027-04-30T22:00:00.000Z')).toBe('in 5 months')
    })

    it('parses Date instances', () => {
        expect(parseDate(new Date('2027-04-30T22:00:00.000Z'))).toBe('in 5 months')
    })

    it('parses Firestore-like objects with seconds', () => {
        const seconds = Math.floor(new Date('2027-04-30T22:00:00.000Z').getTime() / 1000)
        expect(parseDate({ seconds, nanoseconds: 0 })).toBe('in 5 months')
    })

    it('parses Admin SDK serialized objects with _seconds', () => {
        const _seconds = Math.floor(new Date('2027-04-30T22:00:00.000Z').getTime() / 1000)
        expect(parseDate({ _seconds, _nanoseconds: 0 })).toBe('in 5 months')
    })

    it('parses Firestore Timestamp-like objects with toDate()', () => {
        expect(parseDate({ toDate: () => new Date('2027-04-30T22:00:00.000Z') })).toBe('in 5 months')
    })

    it('uses French locale when locale is fr', () => {
        mockLocale.value = 'fr'
        expect(parseDate('2027-04-30T22:00:00.000Z')).toBe('dans 5 mois')
    })

    it('returns empty string for null, undefined, or invalid date values', () => {
        expect(parseDate(null)).toBe('')
        expect(parseDate(undefined)).toBe('')
        expect(parseDate('')).toBe('')
        expect(parseDate('not-a-date')).toBe('')
    })
})
