const dns = require('dns');
const crypto = require('crypto');
const { domainToASCII } = require('url');

// Configuration constants
const CONFIG = {
  VERIFICATION_PREFIX: '_verify',
  TOKEN_EXPIRY_HOURS: 72,
  MAX_RETRIES: 3,
  RETRY_DELAY_MS: 1000,
  DNS_TIMEOUT_MS: 10000,
  MIN_NAMESERVERS_VERIFIED: 1,
};

// DNS answers that mean "this name or record does not exist". The lookup itself
// worked, unlike a timeout or a server error.
const NO_RECORD_CODES = ['ENODATA', 'ENOTFOUND'];

/**
 * Normalizes a domain name for consistent processing. International names are
 * converted to punycode. Throws if the input is not a plain domain name.
 */
function normalizeDomain(domain) {
  if (typeof domain !== 'string') {
    throw new Error('Domain must be a string');
  }

  const trimmed = domain.trim().replace(/\.$/, '');
  // domainToASCII silently drops a path and decodes %xx, so reject those first.
  const ascii = /[\s/\\?#%@:]/.test(trimmed) ? '' : domainToASCII(trimmed);

  if (!ascii || ascii.split('.').includes('')) {
    throw new Error(`Invalid domain: ${JSON.stringify(domain)}`);
  }
  return ascii;
}

/**
 * Generates a secure verification token using HMAC
 */
function generateSecureToken(secret, userId, domain, issuedAt = new Date()) {
  if (!secret || !userId || !domain) {
    throw new Error('Secret, userId, and domain are required');
  }

  const payload = `${userId}|${domain}|${issuedAt.toISOString()}`;
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);

  return hmac.digest('base64url');
}

/**
 * Generates verification instructions with a secure token
 */
function generateVerificationCode(
  domain,
  secret,
  userId,
  businessName = '',
  format = '{{businessName}} Domain Verification: {{token}}',
  issuedAt = new Date()
) {
  const normalizedDomain = normalizeDomain(domain);
  const token = generateSecureToken(secret, userId, normalizedDomain, issuedAt);

  const formattedString = format
    .replace('{{businessName}}', () => businessName)
    .replace('{{token}}', () => token);

  return {
    token,
    formattedString,
    domain: normalizedDomain,
    issuedAt,
    expiresAt: new Date(
      issuedAt.getTime() + CONFIG.TOKEN_EXPIRY_HOURS * 60 * 60 * 1000
    ),
    instructions: `Please add the following TXT record to your DNS settings for ${normalizedDomain}:\nName: ${CONFIG.VERIFICATION_PREFIX}\nValue: ${formattedString}`,
    verificationRecord: {
      name: `${CONFIG.VERIFICATION_PREFIX}.${normalizedDomain}`,
      value: formattedString,
    },
  };
}

/**
 * Finds the nameserver hostnames for a domain. A subdomain usually has none of
 * its own, so this walks up to the parent that does. It stops before the
 * top-level domain, and only walks up when DNS says there is no NS record, not
 * when the lookup fails.
 */
async function findNameservers(domain) {
  const labels = domain.split('.');

  do {
    try {
      const nameservers = await dns.promises.resolveNs(labels.join('.'));
      if (nameservers.length > 0) {
        return nameservers;
      }
    } catch (error) {
      if (!NO_RECORD_CODES.includes(error.code)) {
        throw error;
      }
    }
    labels.shift();
  } while (labels.length > 1);

  throw new Error('No nameservers found');
}

/**
 * Resolves the IP addresses of the authoritative nameservers for a domain
 */
async function resolveAuthoritativeNameservers(domain) {
  const normalizedDomain = normalizeDomain(domain);

  try {
    const nameservers = await findNameservers(normalizedDomain);

    const nameserverIPs = [];
    for (const ns of nameservers) {
      try {
        const ips = await dns.promises.resolve4(ns);
        nameserverIPs.push(...ips);
      } catch (err) {
        console.warn(
          `Warning: Could not resolve nameserver ${ns}: ${err.message}`
        );
      }
    }

    if (nameserverIPs.length === 0) {
      throw new Error('Could not resolve any nameserver IPs');
    }

    return nameserverIPs;
  } catch (error) {
    throw new Error(
      `Failed to resolve nameservers for ${normalizedDomain}: ${error.message}`
    );
  }
}

/**
 * Queries a specific nameserver for TXT records. Resolves to an empty array
 * when the nameserver answers that there is no such record.
 */
async function queryNameserver(nameserverIP, queryName) {
  const resolver = new dns.promises.Resolver({
    timeout: CONFIG.DNS_TIMEOUT_MS,
    tries: 1,
  });
  resolver.setServers([nameserverIP]);

  try {
    const records = await resolver.resolveTxt(queryName);
    // A long TXT value is split into chunks that belong together.
    return records.map((chunks) => chunks.join(''));
  } catch (error) {
    if (NO_RECORD_CODES.includes(error.code)) {
      return [];
    }
    throw error;
  }
}

/**
 * Works out the exact TXT value to look for and when it expires.
 * `expected` is either the result of generateVerificationCode() or the full
 * record value as a string.
 */
function parseExpected(expected, domain, options) {
  const isCode = expected !== null && typeof expected === 'object';
  const value = isCode ? expected.formattedString : expected;
  const expiresAt = isCode ? expected.expiresAt : options.expiresAt;

  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(
      'Expected record must be a non-empty string or the result of generateVerificationCode()'
    );
  }
  if (isCode && expected.domain !== domain) {
    throw new Error(
      `Verification code was issued for ${expected.domain}, not ${domain}`
    );
  }
  if (!isCode && expiresAt === undefined) {
    return { value, expired: false };
  }

  const expiry = expiresAt ? new Date(expiresAt).getTime() : NaN;
  if (Number.isNaN(expiry)) {
    throw new TypeError('expiresAt must be a valid date');
  }
  return { value, expired: Date.now() >= expiry };
}

/**
 * Verifies domain ownership by querying authoritative nameservers
 */
async function verifyDomain(
  domain,
  expected,
  verificationPrefix = CONFIG.VERIFICATION_PREFIX,
  options = {}
) {
  const normalizedDomain = normalizeDomain(domain);

  if (typeof verificationPrefix !== 'string' || !verificationPrefix) {
    throw new TypeError('verificationPrefix must be a non-empty string');
  }

  const { value, expired } = parseExpected(expected, normalizedDomain, options);

  if (expired) {
    return {
      verified: false,
      expired: true,
      domain: normalizedDomain,
      attempt: 0,
      totalNameservers: 0,
      successfulQueries: 0,
      failedQueries: 0,
      matchingRecords: [],
      partialPropagation: false,
      nameserverResults: [],
      timestamp: new Date(),
    };
  }

  const queryName = `${verificationPrefix}.${normalizedDomain}`;
  const maxRetries = Math.max(1, options.maxRetries ?? CONFIG.MAX_RETRIES);
  const retryDelay = options.retryDelay ?? CONFIG.RETRY_DELAY_MS;

  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    if (attempt > 1) {
      // Exponential backoff
      const delay = retryDelay * Math.pow(2, attempt - 2);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    try {
      const nameserverIPs = await resolveAuthoritativeNameservers(
        normalizedDomain
      );

      const results = await Promise.all(
        nameserverIPs.map(async (nameserver) => {
          try {
            const records = await queryNameserver(nameserver, queryName);
            return { nameserver, records, success: true };
          } catch (error) {
            return { nameserver, error: error.message, success: false };
          }
        })
      );

      const answered = results.filter((r) => r.success);
      const failed = results.filter((r) => !r.success);

      if (answered.length === 0) {
        const reasons = failed.map((r) => `${r.nameserver}: ${r.error}`);
        throw new Error(
          `All nameserver queries failed for ${normalizedDomain} (${reasons.join(
            '; '
          )})`
        );
      }

      const matching = answered.filter((r) => r.records.includes(value));

      return {
        verified:
          matching.length >= Math.max(1, CONFIG.MIN_NAMESERVERS_VERIFIED),
        expired: false,
        domain: normalizedDomain,
        attempt,
        totalNameservers: nameserverIPs.length,
        successfulQueries: answered.length,
        failedQueries: failed.length,
        matchingRecords: matching.map((r) => ({
          nameserver: r.nameserver,
          record: value,
        })),
        // Some nameservers have the record and others answered without it.
        partialPropagation:
          matching.length > 0 && matching.length < answered.length,
        nameserverResults: results,
        timestamp: new Date(),
      };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

module.exports = {
  generateVerificationCode,
  verifyDomain,
  generateSecureToken,
  normalizeDomain,
  resolveAuthoritativeNameservers,
  CONFIG,
};
