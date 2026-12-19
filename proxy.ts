import { NextResponse, type NextRequest } from 'next/server';

/** With DASHBOARD_PASSWORD set, the browser asks for it (any user name) before showing anything. */
export function proxy(request: NextRequest) {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return NextResponse.next();
  const [scheme, encoded] = (request.headers.get('authorization') ?? '').split(' ');
  if (scheme === 'Basic' && encoded) {
    const given = atob(encoded).split(':').slice(1).join(':');
    if (given === password) return NextResponse.next();
  }
  return new NextResponse('Password required', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Smart Agriculture", charset="UTF-8"' },
  });
}

export const config = { matcher: ['/((?!_next/static|_next/image|icon.svg).*)'] };
