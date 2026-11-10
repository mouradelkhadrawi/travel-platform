import { NotImplementedException } from '@nestjs/common';

/**
 * Placeholder for endpoints not built yet. Returns HTTP 501 so it's obvious in Swagger.
 * Search the codebase for `todo(` to see remaining work.
 */
export function todo(requirementId: string, hint?: string): never {
  throw new NotImplementedException(`Not implemented yet: ${requirementId}${hint ? ` - ${hint}` : ''}`);
}
