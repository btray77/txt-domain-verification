// Gives ES module users named imports. It wraps the CommonJS build so that both
// share a single CONFIG object.
import lib from './index.js';

export const {
  generateVerificationCode,
  verifyDomain,
  generateSecureToken,
  normalizeDomain,
  resolveAuthoritativeNameservers,
  CONFIG,
} = lib;

export default lib;
