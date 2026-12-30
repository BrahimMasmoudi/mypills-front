import type { Meta, StoryObj } from '@storybook/vue3';
import ValidationPrimaryDialog from './ValidationPrimaryDialog.vue';

const meta: Meta<typeof ValidationPrimaryDialog> = {
  title: 'Molecules/Dialogs/ValidationPrimaryDialog',
  component: ValidationPrimaryDialog,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof ValidationPrimaryDialog>;

export const Default: Story = {
  args: {
    close: (result) => console.log('Dialog closed:', result),
    isPersistent: false,
    scrim: true,
    title: 'Complete treatment',
    message: 'Mark all scheduled doses in this treatment as completed?',
  },
};
