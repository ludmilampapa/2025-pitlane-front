import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow access to public routes, auth pages, and public read-only proxy APIs
  if (
    pathname === "/" ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/api/korven-products") ||
    pathname.startsWith("/api/nutrition-lookup") ||
    pathname.startsWith("/_next") ||
    pathname.includes("favicon") ||
    pathname.match(/\.(svg|png|jpg|jpeg|gif|webp)$/)
  ) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Cryptographically verify user session with Supabase Auth
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (!user) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/login";
    const redirectResponse = NextResponse.redirect(url);

    // Preserve any cookie mutations Supabase performed while validating/clearing the session
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });

    // If auth failed with an invalid/stale refresh token, explicitly clear stale Supabase cookies
    // so the browser does not keep retrying a dead refresh token on /auth/login
    if (error) {
      request.cookies.getAll().forEach((cookie) => {
        if (cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token")) {
          redirectResponse.cookies.set(cookie.name, "", {
            path: "/",
            maxAge: 0,
          });
        }
      });
    }

    return redirectResponse;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
