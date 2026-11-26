import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// Apply migrations/ to the test database before each test file.
await applyD1Migrations((env as any).DB, (env as any).TEST_MIGRATIONS);
