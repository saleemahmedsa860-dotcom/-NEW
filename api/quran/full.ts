import { getFullQuranResponse } from '../../server-lib/quran';

export function GET(_request: Request): Promise<Response> {
  return getFullQuranResponse();
}
