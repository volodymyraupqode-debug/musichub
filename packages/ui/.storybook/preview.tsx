// Every story renders inside `<div data-theme>`: light by default, dark through the toolbar or a
// story's `globals` (the token stylesheet's [data-theme] selectors; no other theme source).
import type { Preview } from '@storybook/react-vite';
import '@musichub/design-tokens/tokens.css';
import '../src/styles.css';
import './preview.css';

const preview: Preview = {
  initialGlobals: { theme: 'light' },
  globalTypes: {
    theme: {
      description: 'Application theme (data-theme)',
      toolbar: {
        title: 'Theme',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
  },
  decorators: [
    (Story, context) => (
      <div data-theme={context.globals.theme === 'dark' ? 'dark' : 'light'} className="mh-preview">
        <Story />
      </div>
    ),
  ],
};

export default preview;
