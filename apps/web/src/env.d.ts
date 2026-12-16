// Environment variables read by the web app (see .env.example).
declare namespace NodeJS {
  interface ProcessEnv {
    readonly NEXT_PUBLIC_API_URL?: string;
    readonly API_INTERNAL_URL?: string;
    /** `1` in the Playwright build only: compiles in the Studio test hooks (never in production). */
    readonly NEXT_PUBLIC_MUSICHUB_TEST_HOOKS?: string;
  }
}
