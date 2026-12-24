import { getHmomenContentResponse } from '../../../../../server-lib/hmomen';

export function GET(request: Request): Promise<Response> {
  const segments = new URL(request.url).pathname.split('/').filter(Boolean);
  const id = segments[segments.length - 1] || '';
  const category = segments[segments.length - 2] || '';
  return getHmomenContentResponse(decodeURIComponent(category), decodeURIComponent(id));
}
