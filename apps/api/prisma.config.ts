import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Reading from process.env allows `prisma generate` to run cleanly in CI without a live DB.
    // Database commands (`migrate`, `db`) fail cleanly if DATABASE_URL is absent or unreachable.
    url: process.env['DATABASE_URL'] ?? '',
  },
});
