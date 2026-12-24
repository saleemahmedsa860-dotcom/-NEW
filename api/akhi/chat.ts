import { handleAkhiChatRequest } from '../../server-lib/akhi';

export function POST(request: Request): Promise<Response> {
  return handleAkhiChatRequest(request);
}
