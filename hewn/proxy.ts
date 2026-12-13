import { NextResponse, type NextRequest } from "next/server";
import { SAMPLES } from "@/lib/samples";

// Library plan pages stream from a prerendered shell, which fixes the status at 200 before the
// page gets a chance to call notFound(). Unknown slugs are caught here instead, so a mistyped or
// retired plan URL answers with a real 404 rather than a page search engines treat as a soft one.
export const config = { matcher: "/plans/:slug" };

export function proxy(request: NextRequest) {
  const slug = request.nextUrl.pathname.split("/")[2] ?? "";
  if (Object.hasOwn(SAMPLES, slug)) return NextResponse.next();
  return NextResponse.rewrite(new URL("/_missing", request.url), { status: 404 });
}
