import type { Meta, StoryObj } from '@storybook/vue3';
import ValidationWithWarningDialog from './ValidationWithWarningDialog.vue';

const meta: Meta<typeof ValidationWithWarningDialog> = {
  title: 'Molecules/Dialogs/ValidationWithWarningDialog',
  component: ValidationWithWarningDialog,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof ValidationWithWarningDialog>;

export const Default: Story = {
  args: {
    close: (result) => console.log('Dialog closed:', result),
    isPersistent: false,
    scrim: true,
    title: 'Delete medication?',
    message: 'This action cannot be undone. All linked reminders will also be affected.',
  },
};
