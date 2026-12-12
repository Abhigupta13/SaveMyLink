import { NextRequest, NextResponse } from 'next/server';

/** Legacy URL used by older app builds and in-flight Custom Tabs. */
export async function GET(req: NextRequest) {
  const url = new URL('/auth/native/done', req.nextUrl.origin);
  url.search = req.nextUrl.search;
  return NextResponse.redirect(url, { status: 307 });
}