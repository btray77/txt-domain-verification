# txt-domain-verification

A production-ready Node.js package for verifying domain ownership through DNS TXT records with authoritative nameserver queries, security features, and comprehensive error handling.

## 🔧 Fixed in v2.0.1

`verifyDomain()` could not verify any domain in v2.0.0. Please upgrade.

- Queries now use Node's built-in DNS resolver. The package has no dependencies.
- The TXT record must match the full value exactly. Pass the whole result of `generateVerificationCode()` (recommended) or its `formattedString`, not the bare `token`.
- Expired codes are rejected, and empty or missing values throw an error.
- Subdomains, international domains, named ES module imports and TypeScript types work.
- `partialPropagation` now means that some nameservers have the record and others do not.

## 🚀 New in v2.0.0

- **Authoritative Nameserver Queries**: Queries domain nameservers directly instead of relying on OS/ISP resolvers
- **Secure Token Generation**: HMAC-based tokens with user binding and expiration
- **Domain Normalization**: Handles punycode, casing, and trailing dots consistently
- **Retry Logic**: Exponential backoff with configurable retry attempts
- **Partial Propagation Detection**: Reports when verification records are still propagating
- **TypeScript Support**: Full type definitions included
- **Dual Build**: Both CommonJS and ESM modules supported

## 🔒 Security Features

- **Fixed TXT Record Name**: Uses `_verify.example.com` for actual verification
- **HMAC Tokens**: Cryptographically secure tokens bound to user, domain, and timestamp
- **Exact Match**: The TXT record must equal the expected value
- **Token Expiration**: Codes expire after 72 hours (change `CONFIG.TOKEN_EXPIRY_HOURS`)
- **DNS-Only Verification**: Makes no HTTP/HTTPS requests

## 📦 Installation

```bash
npm install txt-domain-verification
```

```bash
yarn add txt-domain-verification
```

```bash
pnpm add txt-domain-verification
```

```bash
bun add txt-domain-verification
```

## 🛠️ Usage

### Basic Verification Flow

```javascript
const {
  generateVerificationCode,
  verifyDomain,
  CONFIG,
} = require('txt-domain-verification');

// 1. Generate verification code
const verificationCode = generateVerificationCode(
  'example.com', // Domain to verify
  'your-secret-key', // Secret for HMAC
  'user123', // User identifier
  'AcmeCorp', // Business name (optional)
  '{{businessName}} Verification: {{token}}' // Custom format
);

console.log(verificationCode.instructions);
// Output: Please add the following TXT record to your DNS settings for example.com:
// Name: _verify
// Value: AcmeCorp Verification: sWUODDBiTSiOhxbkHAyqKTA6Dp7hFuWqTkCv06HtH5o

// 2. Save verificationCode (JSON is fine). User adds the TXT record to DNS
// 3. Verify domain ownership. This also checks the domain and the expiry
const result = await verifyDomain('example.com', verificationCode);

if (result.verified) {
  console.log('Domain verified successfully!');
} else if (result.expired) {
  console.log('This code has expired. Generate a new one.');
} else {
  console.log('Record not found yet.');
}
```

`verifyDomain()` returns an object, so always check `result.verified`. `if (result)` is always true.

It throws if the domain or expected value is invalid, or if no nameserver could be reached.

### Verifying a Plain String

You can pass the full record value instead. A string carries no expiry, so pass `expiresAt` if you want it enforced:

```javascript
await verifyDomain('example.com', savedRecordValue, '_verify', {
  expiresAt: savedExpiresAt,
});
```

### Advanced Verification with Options

```javascript
const result = await verifyDomain(
  'example.com',
  verificationCode,
  '_verify', // Custom verification prefix
  {
    maxRetries: 5, // Maximum retry attempts
    retryDelay: 2000, // Base delay between retries (ms)
  }
);

console.log('Verification result:', {
  verified: result.verified,
  domain: result.domain,
  totalNameservers: result.totalNameservers,
  successfulQueries: result.successfulQueries,
  partialPropagation: result.partialPropagation,
  timestamp: result.timestamp,
});
```

### Domain Normalization

```javascript
const { normalizeDomain } = require('txt-domain-verification');

const normalized = normalizeDomain('  EXAMPLE.COM.  ');
console.log(normalized); // 'example.com'

normalizeDomain('münchen.de'); // 'xn--mnchen-3ya.de'
normalizeDomain('https://example.com'); // throws: Invalid domain
```

### Secure Token Generation

```javascript
const { generateSecureToken } = require('txt-domain-verification');

const token = generateSecureToken(
  'secret-key',
  'user123',
  'example.com',
  new Date()
);
```

## 🔧 Configuration

```javascript
const { CONFIG } = require('txt-domain-verification');

console.log(CONFIG);
// {
//   VERIFICATION_PREFIX: '_verify',
//   TOKEN_EXPIRY_HOURS: 72,
//   MAX_RETRIES: 3,
//   RETRY_DELAY_MS: 1000,
//   DNS_TIMEOUT_MS: 10000,
//   MIN_NAMESERVERS_VERIFIED: 1
// }
```

## 📊 Verification Results

The `verifyDomain` function returns detailed information about the verification process:

```javascript
{
  verified: boolean,           // Whether verification succeeded
  expired: boolean,            // Whether the code had expired (no lookup is made)
  domain: string,              // Normalized domain name
  attempt: number,             // Current attempt number
  totalNameservers: number,    // Total nameservers found
  successfulQueries: number,   // Successfully queried nameservers
  failedQueries: number,       // Failed nameserver queries
  matchingRecords: Array,      // Nameservers that have the record
  partialPropagation: boolean, // Some nameservers have the record, others do not yet
  nameserverResults: Array,    // Detailed results from each nameserver
  timestamp: Date              // When verification was performed
}
```

## 🌐 How It Works

1. **Nameserver Resolution**: Finds the domain's authoritative nameservers (or its parent's, for a subdomain)
2. **Direct DNS Queries**: Sends DNS queries directly to each nameserver
3. **Token Verification**: Checks for a TXT record that matches exactly
4. **Propagation Detection**: Reports partial propagation status
5. **Retry Logic**: Implements exponential backoff for failed queries

## 🧪 Testing

```bash
npm test
npm run test:coverage
npm run test:live   # makes real DNS queries
npm run lint
```

## 📦 Building

```bash
npm run build
```

This creates the CommonJS (`dist/index.js`) and ESM (`dist/index.mjs`) entry points and the type definitions.

## 🔄 Migration from v1.x

### Old API (Deprecated)

```javascript
const {
  generateVerificationCode,
  verifyDomain,
} = require('txt-domain-verification');

// Old: Random hex codes
const result = generateVerificationCode('example.com', 'business');
const isVerified = await verifyDomain('example.com', result.formattedString);
```

### New API (Recommended)

```javascript
const {
  generateVerificationCode,
  verifyDomain,
} = require('txt-domain-verification');

// New: Secure HMAC tokens
const verificationCode = generateVerificationCode(
  'example.com',
  'your-secret-key',
  'user123',
  'business'
);

const result = await verifyDomain('example.com', verificationCode);
if (result.verified) {
  // verified
}
```

What to change when upgrading:

- **`verifyDomain()` returns an object, not `true`/`false`.** Replace `if (await verifyDomain(...))` with a check of `.verified`, or every domain will pass.
- The TXT record now goes on `_verify.example.com`, not on `example.com`. Existing v1 records need to be added again.
- `generateVerificationCode()` takes a secret and a user ID, and is no longer async.
- Callbacks are not supported.

## 🚨 Important Notes

- **Secret Management**: Store your secret key securely (environment variables, secret management service)
- **Token Expiry**: Tokens expire after 72 hours by default
- **Single Use**: The library stores nothing. To stop a code being used twice, mark it as used in your application
- **DNS Propagation**: Allow 5-60 minutes for DNS changes to propagate
- **Nameserver Queries**: The library queries authoritative nameservers directly for accuracy
- **Rate Limiting**: Implement rate limiting in your application for production use

## 📄 License

CC BY-SA 4.0

## 🤝 Contributing

Contributions are welcome! Please ensure all tests pass and add tests for new features.

## 📚 Examples

See `example-new.js` for comprehensive usage examples.
