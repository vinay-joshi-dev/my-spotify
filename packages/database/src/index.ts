import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  sonoraPrisma?: PrismaClient;
};

export const prisma: PrismaClient =
  globalForPrisma.sonoraPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.sonoraPrisma = prisma;
}

export * from '@prisma/client';

/**
 * Ensures PostgreSQL search extensions (pg_trgm) and optional pgvector
 * support are enabled when available on the host PostgreSQL instance.
 */
export async function ensureDatabaseExtensions(client: PrismaClient = prisma): Promise<{
  trgmEnabled: boolean;
  pgvectorEnabled: boolean;
}> {
  let trgmEnabled = false;
  let pgvectorEnabled = false;

  try {
    await client.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
    trgmEnabled = true;
  } catch {
    trgmEnabled = false;
  }

  try {
    const available = await client.$queryRawUnsafe<{ name: string }[]>(
      `SELECT name FROM pg_available_extensions WHERE name = 'vector' LIMIT 1;`
    );
    if (available.length > 0) {
      await client.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS vector;`);
      pgvectorEnabled = true;
    }
  } catch {
    pgvectorEnabled = false;
  }

  if (trgmEnabled) {
    const statements = [
      `CREATE INDEX IF NOT EXISTS idx_track_title_trgm ON "Track" USING GIN (title gin_trgm_ops);`,
      `CREATE INDEX IF NOT EXISTS idx_artist_name_trgm ON "Artist" USING GIN (name gin_trgm_ops);`,
      `CREATE INDEX IF NOT EXISTS idx_album_title_trgm ON "Album" USING GIN (title gin_trgm_ops);`,
      `CREATE INDEX IF NOT EXISTS idx_playlist_name_trgm ON "Playlist" USING GIN (name gin_trgm_ops);`,
      `CREATE INDEX IF NOT EXISTS idx_podcast_title_trgm ON "Podcast" USING GIN (title gin_trgm_ops);`,
    ];
    for (const stmt of statements) {
      await client.$executeRawUnsafe(stmt).catch(() => undefined);
    }
  }

  return { trgmEnabled, pgvectorEnabled };
}
