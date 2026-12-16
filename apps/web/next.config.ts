import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    // Always defined, so Next.js inlines it in every build: '1' only in the Playwright build (the
    // Studio test hooks are compiled in), '' otherwise, where every `=== '1'` branch is a constant
    // false and the hooks are removed (scripts/check-test-hooks.mjs verifies the output).
    NEXT_PUBLIC_MUSICHUB_TEST_HOOKS: process.env.NEXT_PUBLIC_MUSICHUB_TEST_HOOKS === '1' ? '1' : '',
  },
};

export default nextConfig;
