import { getHmomenAudioResponse } from '../../../server-lib/hmomen';

export function GET(request: Request): Promise<Response> {
  return getHmomenAudioResponse(request);
}
