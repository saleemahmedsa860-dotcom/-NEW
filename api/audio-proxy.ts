import { getAudioProxyResponse } from '../server-lib/audioProxy';

export function GET(request: Request): Promise<Response> {
  return getAudioProxyResponse(request);
}
