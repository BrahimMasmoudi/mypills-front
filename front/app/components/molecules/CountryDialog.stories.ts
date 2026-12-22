import type { Meta, StoryObj } from '@storybook/vue3';
import CountryDialog from './CountryDialog.vue';

const meta: Meta<typeof CountryDialog> = {
  title: 'Molecules/Dialogs/CountryDialog',
  component: CountryDialog,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof CountryDialog>;

export const Default: Story = {
  args: {
    close: (country) => console.log('Selected country:', country),
    isPersistent: false,
    scrim: true,
  },
};
