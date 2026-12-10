import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "../generated/prisma/client";

declare global {
  var __tubexcolPrisma: PrismaClient | undefined;
  var __tubexcolPgPool: Pool | undefined;
}

const LEGACY_SSL_MODES = new Set(["require", "prefer", "verify-ca"]);

function normalizeDatabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const currentSslMode = parsed.searchParams.get("sslmode")?.toLowerCase();

    if (currentSslMode && LEGACY_SSL_MODES.has(currentSslMode)) {
      parsed.searchParams.set("sslmode", "verify-full");
      return parsed.toString();
    }

    return rawUrl;
  } catch {
    return rawUrl.replace(
      /([?&])sslmode=(require|prefer|verify-ca)(?=&|$)/i,
      "$1sslmode=verify-full"
    );
  }
}

function getDatabaseUrl(): string {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "La variable de entorno DATABASE_URL no está definida. Verifica el archivo .env."
    );
  }
  return normalizeDatabaseUrl(connectionString);
}

function createPgPool(): Pool {
  const pool = new Pool({
    connectionString: getDatabaseUrl(),
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 8000,
    statement_timeout: 10000,
    query_timeout: 10000,
    keepAlive: true,
  });

  pool.on("error", (err: Error) => {
    console.error("PG pool error:", err.message);
  });

  return pool;
}

function createPrismaClient(pool: Pool): PrismaClient {
  const adapter = new PrismaPg(pool, { disposeExternalPool: true });
  return new PrismaClient({ adapter });
}

const pgPool: Pool = globalThis.__tubexcolPgPool ?? createPgPool();

export const prisma: PrismaClient =
  globalThis.__tubexcolPrisma ?? createPrismaClient(pgPool);

if (process.env.NODE_ENV !== "production") {
  globalThis.__tubexcolPgPool = pgPool;
  globalThis.__tubexcolPrisma = prisma;
}
