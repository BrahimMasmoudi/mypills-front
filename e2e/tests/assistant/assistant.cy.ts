import { medicationId, testEmail, testUid } from '../../support/e2e'

describe('Conversational Assistant ($0 Template Builder)', () => {
    const reminderId = 'rem-assistant-e2e-1'

    beforeEach(() => {
        const soonExpiry = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString()

        cy.callFirestore('set', `medications/${medicationId}`, {
            medicationId,
            uid: testUid,
            email: testEmail,
            name: 'Doliprane 1000mg',
            status: 'valid',
            quantity: 10,
            unitsPerBox: 10,
            numberOfBoxes: 1,
            unit: 'pills',
            expiryDate: soonExpiry,
            createdAt: new Date(),
            updatedAt: new Date(),
        })

        cy.callFirestore('set', `reminders/${reminderId}`, {
            reminderId,
            userId: testUid,
            medName: 'Doliprane 1000mg',
            medicationId,
            sicknessName: 'Headache',
            quantity: 1,
            unit: 'pills',
            scheduledTime: new Date(Date.now() + 60 * 60 * 1000),
            status: 'pending',
        })
    })

    it('runs expiring, reminders, stock update, delete confirmation, and clear chat', () => {
        cy.visit('/medications')
        cy.get('[data-cy="medication-card"]', { timeout: 25000 }).should('contain', 'Doliprane 1000mg')


        // Open assistant modal
        cy.get('[data-cy="assistant-fab"] > .v-fab__container > .v-btn').should('be.visible').click()
        cy.get('[data-cy="assistant-starter-expiring"]').should('be.visible')

        // 1. Check expiring medications ($0 read)
        cy.get('[data-cy="assistant-starter-expiring"]').click()
        cy.get('[data-cy="assistant-template-run"]').click()
        cy.get('.assistant-modal-card').should('contain', 'Doliprane 1000mg')

        // 2. Check remiders ($0 read with structured schedule chips)
        cy.get('[data-cy="assistant-starter-reminders"]').click()
        cy.get('[data-cy="assistant-template-run"]').click()
        cy.get('[data-cy="assistant-reminder-list"]').should('be.visible')
        cy.get('[data-cy="assistant-reminder-list"]').should('contain', 'Doliprane 1000mg')
        cy.get('[data-cy="assistant-reminder-list"]').should('contain', '1 pills')

        // 3. Update stock ($0 write: used 1 pill -> 10 -> 9)
        cy.get('[data-cy="assistant-starter-updateStock"]').click()
        cy.get('[data-cy="assistant-select-med-chip"]').click()
        cy.get('.v-overlay-container .v-list-item').contains('Doliprane 1000mg').click()
        cy.get('[data-cy="assistant-template-run"]').click()
        cy.get('[data-cy="medication-card"]', { timeout: 15000 }).should('contain', '9')

        // 4. Delete medication ($0 write via AssistantActionCard confirmation)
        cy.get('[data-cy="assistant-starter-deleteMedication"]').click()
        cy.get('[data-cy="assistant-select-med-chip"]').click()
        cy.get('.v-overlay-container .v-list-item').contains('Doliprane 1000mg').click()
        cy.get('[data-cy="assistant-template-run"]').click()

        cy.get('[data-cy="assistant-action-card"]').should('be.visible')
        cy.get('[data-cy="assistant-confirm-button"]').click()
        cy.get('[data-cy="assistant-confirm-button"]', { timeout: 15000 }).should('not.exist')
        cy.get('[data-cy="medication-card"]', { timeout: 15000 }).should('not.exist')

        // 5. Clear chat history
        cy.get('[data-cy="assistant-clear-button"]').click()
        cy.get('[data-cy="assistant-reminder-list"]').should('not.exist')
    })
})
