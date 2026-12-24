export function GET(): Response {
  return Response.json(
    { status: 'ok', service: 'al-sakina-api' },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
