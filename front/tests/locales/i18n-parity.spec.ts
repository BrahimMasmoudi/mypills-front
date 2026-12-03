import { describe, it, expect } from 'vitest'
import en from '~/locales/en.json'
import fr from '~/locales/fr.json'
import { VALID_FORMS } from '~/types/medication'

type JsonObject = Record<string, unknown>

const collectLeafPaths = (obj: JsonObject, prefix = ''): Map<string, string> => {
    const paths = new Map<string, string>()

    for (const [key, value] of Object.entries(obj)) {
        const path = prefix ? `${prefix}.${key}` : key
        if (Array.isArray(value)) {
            paths.set(path, `array:${value.length}`)
        } else if (value !== null && typeof value === 'object') {
            for (const [nestedPath, kind] of collectLeafPaths(value as JsonObject, path)) {
                paths.set(nestedPath, kind)
            }
        } else {
            paths.set(path, typeof value)
        }
    }

    return paths
}

describe('i18n locale parity', () => {
    it('maintains identical key trees and value shapes across en.json and fr.json', () => {
        const enPaths = collectLeafPaths(en as JsonObject)
        const frPaths = collectLeafPaths(fr as JsonObject)

        const missingInFr = [...enPaths.keys()].filter(k => !frPaths.has(k))
        const missingInEn = [...frPaths.keys()].filter(k => !enPaths.has(k))

        expect(missingInFr).toEqual([])
        expect(missingInEn).toEqual([])

        for (const [key, type] of enPaths.entries()) {
            expect(frPaths.get(key), `Type mismatch for locale key "${key}"`).toBe(type)
        }
    })

    it('defines every VALID_FORMS entry under forms.* in both en.json and fr.json', () => {
        const enFormKeys = Object.keys(en.forms).sort()
        const frFormKeys = Object.keys(fr.forms).sort()
        const expectedFormKeys = [...VALID_FORMS].sort()

        expect(enFormKeys).toEqual(expectedFormKeys)
        expect(frFormKeys).toEqual(expectedFormKeys)
    })
})
