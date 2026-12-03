import { medicationId, testEmail, testUid } from "../../support/e2e";

describe('Medication Deletion Flow', () => {
    it('should delete a medication through the UI and reflect in the database', () => {
        const medicationSeed = {
            medicationId: medicationId,
            uid: testUid,
            email: testEmail,
            name: 'Doliprane 1000mg',
            quantity: 10,
            status: 'valid',
            createdAt: new Date(),
            updatedAt: new Date(),
            expiryDate: new Date('2026-12-31T23:59:59Z').toISOString(),
            details: {
                company: 'SANOFI AVENTIS FRANCE',
                ingredients: [{ substance: 'PARACÉTAMOL', dosage: '1000 mg' }]
            }
        }

        cy.callFirestore('set', `medications/${medicationId}`, medicationSeed)

        cy.visit('/medications')
        cy.get('[data-cy="medication-card"]').should('be.visible')

        cy.get(`[data-cy="pill-menu-button"]`).first().click()
        cy.get(`[data-cy="menu-delete-button"]`).click()
        cy.get('[data-cy="confirm-deletion-button"]').click()

        // FIX 1: Wait for UI to sync (card disappears)
        cy.contains('Doliprane 1000mg').should('not.exist')

        // Verify document is soft-deleted in Firestore
        cy.callFirestore('get', `medications/${medicationId}`).should((doc: any) => {
            expect(doc).to.not.be.null
            expect(doc.status).to.eq('disabled')
            expect(doc.deletedAt).to.exist
        })
    })
})