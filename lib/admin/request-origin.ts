export function isSameSiteOrigin(request: { headers: Headers; nextUrl: { origin: string } }) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  const expected = configured ? URL.parse(configured)?.origin : request.nextUrl.origin;
  return Boolean(expected && request.headers.get("origin") === expected);
}
