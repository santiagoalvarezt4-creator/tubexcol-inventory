import { NextResponse, type NextRequest } from "next/server";
import { Role } from "./generated/prisma/enums";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./lib/auth/token";

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, searchParams } = request.nextUrl;
  const rawToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = rawToken ? await verifySessionToken(rawToken) : null;

  if (pathname === "/") {
    const target = session ? "/dashboard" : "/login";
    const response = NextResponse.redirect(new URL(target, request.url));
    if (rawToken && !session) {
      response.cookies.delete(SESSION_COOKIE_NAME);
    }
    return response;
  }

  if (pathname === "/login") {
    if (searchParams.get("expired") === "1") {
      const response = NextResponse.next();
      if (rawToken) {
        response.cookies.delete(SESSION_COOKIE_NAME);
      }
      return response;
    }

    if (session) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    const response = NextResponse.next();
    if (rawToken) {
      response.cookies.delete(SESSION_COOKIE_NAME);
    }
    return response;
  }

  if (!session) {
    const response = NextResponse.redirect(new URL("/login", request.url));
    if (rawToken) {
      response.cookies.delete(SESSION_COOKIE_NAME);
    }
    return response;
  }

  if (
    pathname.startsWith("/dashboard/usuarios") &&
    session.role !== Role.ADMIN
  ) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
