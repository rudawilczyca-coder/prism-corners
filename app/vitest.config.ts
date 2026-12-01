import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Tests run inside the Workers runtime (workerd, via Miniflare) with local D1 and R2.
// Nothing here talks to Cloudflare: Turnstile's siteverify call is mocked in the tests.
export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            TURNSTILE_SECRET: '1x0000000000000000000000000000000AA',
            ADMIN_KEY: 'test-admin-key-0123456789',
            IP_SALT: 'test-salt',
            // The existing suites test the picture paths; test/pictures-closed.test.ts covers the launch setting.
            PICTURES: 'on',
          },
        },
      }),
    ],
    test: {
      include: ['test/**/*.test.ts'],
      setupFiles: ['./test/setup.ts'],
    },
  };
});
