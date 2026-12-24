import { getFullQuranResponse } from '../../../server-lib/quran';

// Keep compatibility with deployments/clients that request /api/quran/full/1.
// The mushaf downloader expects the same full-corpus response as /api/quran/full.
export function GET(_request: Request): Promise<Response> {
  return getFullQuranResponse();
}
