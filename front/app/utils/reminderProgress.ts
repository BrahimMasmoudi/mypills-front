import type { ReminderStatus } from '~/types/reminder'

/**
 * Computes reminder treatment progress (0-100).
 * Only completed ('done') treatments return 100 so pending or redone reminders
 * never falsely display 100% completion even for single-dose or overdue schedules.
 */
export const computeReminderProgress = (
    status: ReminderStatus,
    startDate: Date | string,
    endDate: Date | string,
    nowMs: number = Date.now(),
): number => {
    if (status === 'done') return 100

    const start = new Date(startDate).getTime()
    const end = new Date(endDate).getTime()

    if (Number.isNaN(start) || Number.isNaN(end) || nowMs < start) return 0

    const total = end - start
    if (total <= 0) return 0
    if (nowMs >= end) return 99

    const elapsed = nowMs - start
    return Math.min(99, Math.max(0, (elapsed / total) * 100))
}
