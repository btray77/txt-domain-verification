export interface VerificationResult {
  verified: boolean;
  /** True when the code had expired. No DNS lookup is made in that case. */
  expired: boolean;
  domain: string;
  attempt: number;
  totalNameservers: number;
  successfulQueries: number;
  failedQueries: number;
  matchingRecords: Array<{
    nameserver: string;
    record: string;
  }>;
  /** Some nameservers have the record and others answered without it. */
  partialPropagation: boolean;
  nameserverResults: Array<{
    nameserver: string;
    records?: string[];
    error?: string;
    success: boolean;
  }>;
  timestamp: Date;
}

export interface VerificationRecord {
  name: string;
  value: string;
}

export interface VerificationCodeResult {
  token: string;
  formattedString: string;
  domain: string;
  issuedAt: Date;
  expiresAt: Date;
  instructions: string;
  verificationRecord: VerificationRecord;
}

export interface VerificationOptions {
  maxRetries?: number;
  retryDelay?: number;
  /** Expiry for a record passed as a string. Ignored when a code object is passed. */
  expiresAt?: Date | string | number;
}

/**
 * The parts of a VerificationCodeResult that verifyDomain needs. Dates may be
 * strings, so a code that was stored as JSON can be passed straight back in.
 */
export interface ExpectedCode {
  formattedString: string;
  domain: string;
  expiresAt: Date | string | number;
}

export interface Config {
  VERIFICATION_PREFIX: string;
  TOKEN_EXPIRY_HOURS: number;
  MAX_RETRIES: number;
  RETRY_DELAY_MS: number;
  DNS_TIMEOUT_MS: number;
  MIN_NAMESERVERS_VERIFIED: number;
}

/**
 * Normalizes a domain name for consistent processing
 */
export function normalizeDomain(domain: string): string;

/**
 * Generates a secure verification token using HMAC
 */
export function generateSecureToken(
  secret: string,
  userId: string,
  domain: string,
  issuedAt?: Date
): string;

/**
 * Generates verification instructions with a secure token
 */
export function generateVerificationCode(
  domain: string,
  secret: string,
  userId: string,
  businessName?: string,
  format?: string,
  issuedAt?: Date
): VerificationCodeResult;

/**
 * Resolves authoritative nameservers for a domain
 */
export function resolveAuthoritativeNameservers(
  domain: string
): Promise<string[]>;

/**
 * Verifies domain ownership by querying authoritative nameservers. The TXT
 * record must match exactly. Pass the result of generateVerificationCode() to
 * have its domain and expiry checked, or the full record value as a string.
 */
export function verifyDomain(
  domain: string,
  expected: ExpectedCode | string,
  verificationPrefix?: string,
  options?: VerificationOptions
): Promise<VerificationResult>;

export const CONFIG: Config;
