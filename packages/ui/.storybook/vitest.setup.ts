// Applies the Storybook preview (decorators, globals, CSS) to the stories run by Vitest.
import { setProjectAnnotations } from '@storybook/react-vite';
import preview from './preview';

setProjectAnnotations([preview]);
