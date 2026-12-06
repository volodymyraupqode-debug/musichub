import react from '@musichub/config/eslint/react';
import { defineConfig } from 'eslint/config';

export default defineConfig(react, { ignores: ['storybook-static/**', 'consumer/dist/**'] });
