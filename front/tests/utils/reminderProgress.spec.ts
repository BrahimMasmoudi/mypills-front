import { describe, it, expect } from 'vitest'
import { computeReminderProgress } from '~/utils/reminderProgress'

describe('computeReminderProgress', () => {
    it('returns 100 when status is done', () => {
        const progress = computeReminderProgress(
            'done',
            '2026-12-03T08:00:00Z',
            '2026-12-05T08:00:00Z',
            new Date('2026-12-03T09:00:00Z').getTime(),
        )
        expect(progress).toBe(100)
    })

    it('returns 0 when a pending reminder has not started yet', () => {
        const progress = computeReminderProgress(
            'pending',
            '2026-12-03T12:00:00Z',
            '2026-12-05T12:00:00Z',
            new Date('2026-12-03T10:00:00Z').getTime(),
        )
        expect(progress).toBe(0)
    })

    it('returns 0 for a single-dose pending or redone reminder even when now >= scheduledTime', () => {
        const scheduled = '2026-12-03T10:00:00Z'
        expect(
            computeReminderProgress('pending', scheduled, scheduled, new Date('2026-12-03T10:00:00Z').getTime()),
        ).toBe(0)
        expect(
            computeReminderProgress('pending', scheduled, scheduled, new Date('2026-12-03T10:05:00Z').getTime()),
        ).toBe(0)
    })

    it('computes elapsed percentage mid-course and caps pending reminders below 100', () => {
        const start = '2026-12-03T00:00:00Z'
        const end = '2026-12-05T00:00:00Z'

        expect(
            computeReminderProgress('pending', start, end, new Date('2026-12-04T00:00:00Z').getTime()),
        ).toBe(50)

        expect(
            computeReminderProgress('pending', start, end, new Date('2026-12-06T00:00:00Z').getTime()),
        ).toBe(99)
    })
})
