import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "../generated/prisma/client";

declare global {
  var __tubexcolPrisma: PrismaClient | undefined;
  var __tubexcolPgPool: Pool | undefined;
}

function getDatabaseUrl(): string {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "La variable de entorno DATABASE_URL no está definida. Verifica el archivo .env."
    );
  }
  return connectionString;
}

function createPgPool(): Pool {
  return new Pool({
    connectionString: getDatabaseUrl(),
  });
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
