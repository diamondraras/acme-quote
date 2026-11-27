import { NextResponse, type NextRequest } from "next/server";

/** Basic auth on the web UI when UI_PASSWORD is set (the tunnel makes the service public). /api uses x-api-key. */
export function middleware(req: NextRequest) {
  const password = process.env.UI_PASSWORD;
  if (!password || req.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Basic ")) {
    const [, pass] = atob(auth.slice(6)).split(":");
    if (pass === password) return NextResponse.next();
  }
  return new NextResponse("Authentification requise", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Acme devis"' } });
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"] };
