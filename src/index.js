const dns = require('dns');
const { Client } = require('dns2');
const crypto = require('crypto');

// Configuration constants
const CONFIG = {
  VERIFICATION_PREFIX: '_verify',
  TOKEN_EXPIRY_HOURS: 72,
  MAX_RETRIES: 3,
  RETRY_DELAY_MS: 1000,
  DNS_TIMEOUT_MS: 10000,
  MIN_NAMESERVERS_VERIFIED: 1,
};

/**
 * Normalizes a domain name for consistent processing
 */
function normalizeDomain(domain) {
  if (typeof domain !== 'string') {
    throw new Error('Domain must be a string');
  }
  return domain.trim().toLowerCase().replace(/\.$/, '');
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
    .replace('{{businessName}}', businessName)
    .replace('{{token}}', token);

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
 * Resolves authoritative nameservers for a domain
 */
async function resolveAuthoritativeNameservers(domain) {
  const normalizedDomain = normalizeDomain(domain);

  try {
    const nameservers = await dns.promises.resolveNs(normalizedDomain);
    if (!nameservers || nameservers.length === 0) {
      throw new Error(`No nameservers found for ${normalizedDomain}`);
    }

    // Resolve IP addresses for nameservers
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
      throw new Error(
        `Could not resolve any nameserver IPs for ${normalizedDomain}`
      );
    }

    return nameserverIPs;
  } catch (error) {
    throw new Error(
      `Failed to resolve nameservers for ${normalizedDomain}: ${error.message}`
    );
  }
}

/**
 * Queries a specific nameserver for TXT records
 */
async function queryNameserver(nameserverIP, domain, verificationPrefix) {
  return new Promise((resolve, reject) => {
    const client = new Client({
      nameServers: [nameserverIP],
      timeout: CONFIG.DNS_TIMEOUT_MS,
    });

    const queryName = `${verificationPrefix}.${domain}`;

    client.on('message', (response) => {
      const answers = response.answers || [];
      const txtRecords = answers
        .filter((answer) => answer.type === 'TXT')
        .map((answer) => answer.data.join(''));

      resolve(txtRecords);
    });

    client.on('error', (error) => {
      reject(
        new Error(
          `Nameserver query failed for ${nameserverIP}: ${error.message}`
        )
      );
    });

    client.on('timeout', () => {
      reject(new Error(`Nameserver query timeout for ${nameserverIP}`));
    });

    client.query(queryName, 'TXT');
  });
}

/**
 * Verifies domain ownership by querying authoritative nameservers
 */
async function verifyDomain(
  domain,
  expectedToken,
  verificationPrefix = CONFIG.VERIFICATION_PREFIX,
  options = {}
) {
  const normalizedDomain = normalizeDomain(domain);
  const maxRetries = options.maxRetries || CONFIG.MAX_RETRIES;
  const retryDelay = options.retryDelay || CONFIG.RETRY_DELAY_MS;

  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // Get authoritative nameservers
      const nameserverIPs = await resolveAuthoritativeNameservers(
        normalizedDomain
      );

      // Query each nameserver for TXT records
      const verificationPromises = nameserverIPs.map(async (nsIP) => {
        try {
          const txtRecords = await queryNameserver(
            nsIP,
            normalizedDomain,
            verificationPrefix
          );
          return { nameserver: nsIP, records: txtRecords, success: true };
        } catch (error) {
          return { nameserver: nsIP, error: error.message, success: false };
        }
      });

      const results = await Promise.all(verificationPromises);
      const successfulQueries = results.filter((r) => r.success);
      const failedQueries = results.filter((r) => !r.success);

      // Check if any successful query contains the expected token
      let tokenFound = false;
      let matchingRecords = [];

      for (const query of successfulQueries) {
        for (const record of query.records) {
          if (record.includes(expectedToken)) {
            tokenFound = true;
            matchingRecords.push({
              nameserver: query.nameserver,
              record: record,
            });
          }
        }
      }

      const verificationResult = {
        verified: tokenFound,
        domain: normalizedDomain,
        attempt: attempt,
        totalNameservers: nameserverIPs.length,
        successfulQueries: successfulQueries.length,
        failedQueries: failedQueries.length,
        matchingRecords: matchingRecords,
        partialPropagation:
          successfulQueries.length > 0 &&
          successfulQueries.length < nameserverIPs.length,
        nameserverResults: results,
        timestamp: new Date(),
      };

      if (tokenFound) {
        return verificationResult;
      }

      // If we have some successful queries but no token found, this might indicate
      // the record is still propagating or there's a mismatch
      if (successfulQueries.length > 0) {
        return verificationResult;
      }

      // All queries failed, this might be a temporary issue
      lastError = new Error(
        `All nameserver queries failed for ${normalizedDomain}`
      );
    } catch (error) {
      lastError = error;

      if (attempt < maxRetries) {
        // Exponential backoff
        const delay = retryDelay * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw (
    lastError || new Error(`Verification failed after ${maxRetries} attempts`)
  );
}

module.exports = {
  generateVerificationCode,
  verifyDomain,
  generateSecureToken,
  normalizeDomain,
  resolveAuthoritativeNameservers,
  CONFIG,
};
