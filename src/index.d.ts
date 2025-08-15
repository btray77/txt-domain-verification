export interface VerificationResult {
  verified: boolean;
  domain: string;
  attempt: number;
  totalNameservers: number;
  successfulQueries: number;
  failedQueries: number;
  matchingRecords: Array<{
    nameserver: string;
    record: string;
  }>;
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
 * Queries a specific nameserver for TXT records
 */
export function queryNameserver(
  nameserverIP: string,
  domain: string,
  verificationPrefix: string
): Promise<string[]>;

/**
 * Verifies domain ownership by querying authoritative nameservers
 */
export function verifyDomain(
  domain: string,
  expectedToken: string,
  verificationPrefix?: string,
  options?: VerificationOptions
): Promise<VerificationResult>;

export const CONFIG: Config;
