import { SignJWT, jwtVerify } from "jose";
import {
  sessionPayloadSchema,
  type SessionPayload,
} from "../../validations/auth.schema";

export const SESSION_COOKIE_NAME = "tubexcol_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8; // 8 horas

const JWT_ALGORITHM = "HS256";

function getJwtSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error(
      "La variable de entorno JWT_SECRET debe estar configurada con al menos 16 caracteres."
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  payload: SessionPayload
): Promise<string> {
  const validated = sessionPayloadSchema.parse(payload);
  return new SignJWT({
    userId: validated.userId,
    name: validated.name,
    email: validated.email,
    role: validated.role,
  })
    .setProtectedHeader({ alg: JWT_ALGORITHM })
    .setSubject(validated.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(), {
      algorithms: [JWT_ALGORITHM],
    });

    const parsed = sessionPayloadSchema.safeParse({
      userId: payload.userId,
      name: payload.name,
      email: payload.email,
      role: payload.role,
    });

    if (!parsed.success) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}

export type { SessionPayload };
