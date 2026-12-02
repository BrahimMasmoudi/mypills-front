import { formatDistance } from 'date-fns'
import DateFnsAdapter from '@date-io/date-fns'
import { useI18n } from 'vue-i18n'
import { enGB, fr } from 'date-fns/locale'

type DateInput =
    | Date
    | string
    | number
    | { seconds: string | number, nanoseconds?: string | number }
    | { _seconds: string | number, _nanoseconds?: string | number }
    | { toDate: () => Date }

const toDate = (date: DateInput | null | undefined): Date | null => {
    if (date === null || date === undefined || date === '') return null
    if (date instanceof Date) return Number.isNaN(date.getTime()) ? null : date
    if (typeof date === 'object') {
        if ('toDate' in date && typeof date.toDate === 'function') {
            const converted = date.toDate()
            return Number.isNaN(converted.getTime()) ? null : converted
        }
        if ('seconds' in date) {
            const converted = new Date(Number(date.seconds) * 1000)
            return Number.isNaN(converted.getTime()) ? null : converted
        }
        if ('_seconds' in date) {
            const converted = new Date(Number(date._seconds) * 1000)
            return Number.isNaN(converted.getTime()) ? null : converted
        }
        return null
    }
    const parsed = new Date(date)
    return Number.isNaN(parsed.getTime()) ? null : parsed
}

export const parseDate = (date: DateInput | null | undefined) => {
    const { locale } = useI18n()
    const parsed = toDate(date)
    if (!parsed) return ''
    return formatDistance(parsed, new Date(), {
        addSuffix: true,
        locale: locale.value === 'fr' ? fr : enGB,
    })
}

export const parseSelectedDate = (date: Date) => {
    const dateFns = new DateFnsAdapter()
    const utcDate = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
    const formattedDate = new Date(utcDate)
    return dateFns.parseISO(formattedDate.toISOString())
}
