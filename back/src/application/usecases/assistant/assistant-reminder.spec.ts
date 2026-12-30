import { createAssistantMocks, makeReminder, superAuth } from './assistant-test-helpers'

describe('Assistant Reminder Flows', () => {
    it('creates, updates, and deletes reminders via confirmation', async () => {
        const { aiGateway, handleMsg, confirmAction, createReminderUC, reminderRepo, deleteRemindersUC } = createAssistantMocks()

        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'createReminder',
                args: {
                    medicationId: 'med-1',
                    sicknessName: 'Headache',
                    scheduledTime: '2026-12-20T09:00',
                    quantity: 1,
                },
            }],
        })
        await handleMsg.execute('Remind me tomorrow at 9 AM', 'en', superAuth, 'req-1')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-2')
        expect(createReminderUC.execute).toHaveBeenCalledTimes(1)

        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'updateReminder',
                args: { reminderId: 'rem-1', scheduledTime: '2026-12-20T10:00' },
            }],
        })
        await handleMsg.execute('Change reminder to 10 AM', 'en', superAuth, 'req-3')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-4')
        expect(reminderRepo.updateReminderTime).toHaveBeenCalledWith('rem-1', expect.any(Date), 'user-1')

        aiGateway.generateTurn.mockResolvedValueOnce({
            functionCalls: [{
                name: 'deleteReminder',
                args: { reminderIds: ['rem-1'] },
            }],
        })
        await handleMsg.execute('Delete my reminder', 'en', superAuth, 'req-5')
        await confirmAction.execute('a-1', 'confirm', superAuth, 'req-6')
        expect(deleteRemindersUC.execute).toHaveBeenCalledWith(['rem-1'], 'user-1')
    })

    it('prevents accessing another user reminder or medication', async () => {
        const { aiGateway, handleMsg, reminderRepo } = createAssistantMocks()
        reminderRepo.getById.mockResolvedValueOnce(makeReminder({ userId: 'other-user' }))

        aiGateway.generateTurn
            .mockResolvedValueOnce({
                functionCalls: [{ name: 'deleteReminder', args: { reminderIds: ['rem-1'] } }],
            })
            .mockResolvedValueOnce({
                text: 'Reminder not found or unauthorized.',
            })

        const res = await handleMsg.execute('Delete rem-1', 'en', superAuth, 'req-1')
        expect(res.assistantMessage.actionPreview).toBeUndefined()
    })
})
