import { NextResponse, type NextRequest } from 'next/server';

// The kitchen display is only reachable from the home network.
// ALLOWED_IPS: comma-separated IPv4/IPv6 addresses.
// IP_ALLOWLIST_ENFORCE: "true" blocks, anything else only logs (report-only).
// TRUSTED_PROXY_HOPS: entries Google's proxies append to X-Forwarded-For after
//   the client address. Everything before that entry can be set by the client
//   and must not be trusted.
const ALLOWED_IPS = (process.env.ALLOWED_IPS ?? '')
  .split(',')
  .map(ip => ip.trim())
  .filter(Boolean);
const ENFORCE = process.env.IP_ALLOWLIST_ENFORCE === 'true';
const TRUSTED_PROXY_HOPS = Number(process.env.TRUSTED_PROXY_HOPS ?? '1');

function clientIp(request: NextRequest): string | null {
  const entries = (request.headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean);
  return entries[entries.length - 1 - TRUSTED_PROXY_HOPS] ?? null;
}

export function middleware(request: NextRequest) {
  const ip = clientIp(request);
  const allowed = ip !== null && ALLOWED_IPS.includes(ip);

  if (!allowed || !ENFORCE) {
    console.warn(
      `IP allowlist ${allowed ? 'allows' : ENFORCE ? 'blocked' : 'would block'} ${request.nextUrl.pathname}: ` +
        `client=${ip ?? 'unknown'} x-forwarded-for=${request.headers.get('x-forwarded-for') ?? ''}`
    );
  }
  if (allowed || !ENFORCE) {
    return NextResponse.next();
  }
  return new NextResponse('Forbidden', {
    status: 403,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export const config = {
  // Everything except build assets, and the office display, which runs
  // elsewhere and shows no photos.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|office|api/office-weather).*)'],
};
