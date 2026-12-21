const {
  normalizeDomain,
  generateSecureToken,
  generateVerificationCode,
  CONFIG,
} = require('./index');

describe('Domain Verification Library', () => {
  describe('normalizeDomain', () => {
    test('should normalize domain correctly', () => {
      expect(normalizeDomain('EXAMPLE.COM')).toBe('example.com');
      expect(normalizeDomain('  example.com  ')).toBe('example.com');
      expect(normalizeDomain('example.com.')).toBe('example.com');
      expect(normalizeDomain('www.example.com')).toBe('www.example.com');
    });

    test('should throw error for non-string input', () => {
      expect(() => normalizeDomain(null)).toThrow('Domain must be a string');
      expect(() => normalizeDomain(undefined)).toThrow(
        'Domain must be a string'
      );
      expect(() => normalizeDomain(123)).toThrow('Domain must be a string');
    });

    test('should convert international domains to punycode', () => {
      expect(normalizeDomain('MÜNCHEN.de')).toBe('xn--mnchen-3ya.de');
    });

    test.each([
      '',
      '   ',
      'https://example.com',
      'example.com/path',
      'example.com:80',
      'user@example.com',
      'ex%61mple.com',
      'a b.com',
      'a..com',
    ])('should reject %j, which is not a domain name', (input) => {
      expect(() => normalizeDomain(input)).toThrow('Invalid domain');
    });
  });

  describe('generateSecureToken', () => {
    const secret = 'test-secret-key';
    const userId = 'user123';
    const domain = 'example.com';
    const issuedAt = new Date('2023-01-01T00:00:00Z');

    test('should generate consistent tokens for same inputs', () => {
      const token1 = generateSecureToken(secret, userId, domain, issuedAt);
      const token2 = generateSecureToken(secret, userId, domain, issuedAt);
      expect(token1).toBe(token2);
    });

    test('should generate different tokens for different inputs', () => {
      const token1 = generateSecureToken(secret, userId, domain, issuedAt);
      const token2 = generateSecureToken(secret, 'user456', domain, issuedAt);
      expect(token1).not.toBe(token2);
    });

    test('should throw error for missing parameters', () => {
      expect(() => generateSecureToken()).toThrow(
        'Secret, userId, and domain are required'
      );
      expect(() => generateSecureToken(secret)).toThrow(
        'Secret, userId, and domain are required'
      );
      expect(() => generateSecureToken(secret, userId)).toThrow(
        'Secret, userId, and domain are required'
      );
    });
  });

  describe('generateVerificationCode', () => {
    const secret = 'test-secret-key';
    const userId = 'user123';
    const domain = 'example.com';
    const businessName = 'TestBusiness';

    test('should generate complete verification code result', () => {
      const result = generateVerificationCode(
        domain,
        secret,
        userId,
        businessName
      );

      expect(result).toHaveProperty('token');
      expect(result).toHaveProperty('formattedString');
      expect(result).toHaveProperty('domain');
      expect(result).toHaveProperty('issuedAt');
      expect(result).toHaveProperty('expiresAt');
      expect(result).toHaveProperty('instructions');
      expect(result).toHaveProperty('verificationRecord');

      expect(result.domain).toBe('example.com');
      expect(result.verificationRecord.name).toBe('_verify.example.com');
      expect(result.verificationRecord.value).toBe(result.formattedString);
    });

    test('should use custom format string', () => {
      const customFormat = '{{businessName}} - {{token}}';
      const result = generateVerificationCode(
        domain,
        secret,
        userId,
        businessName,
        customFormat
      );

      expect(result.formattedString).toBe('TestBusiness - ' + result.token);
    });

    test('should normalize domain in result', () => {
      const result = generateVerificationCode(
        'EXAMPLE.COM',
        secret,
        userId,
        businessName
      );
      expect(result.domain).toBe('example.com');
      expect(result.verificationRecord.name).toBe('_verify.example.com');
    });
  });

  describe('generateVerificationCode with special characters', () => {
    test('should insert the business name literally', () => {
      const result = generateVerificationCode('example.com', 's', 'u', 'A$&B');
      expect(result.formattedString).toBe(
        `A$&B Domain Verification: ${result.token}`
      );
    });
  });

  describe('CONFIG', () => {
    test('should have expected configuration values', () => {
      expect(CONFIG).toHaveProperty('VERIFICATION_PREFIX');
      expect(CONFIG).toHaveProperty('TOKEN_EXPIRY_HOURS');
      expect(CONFIG).toHaveProperty('MAX_RETRIES');
      expect(CONFIG).toHaveProperty('RETRY_DELAY_MS');
      expect(CONFIG).toHaveProperty('DNS_TIMEOUT_MS');
      expect(CONFIG).toHaveProperty('MIN_NAMESERVERS_VERIFIED');

      expect(CONFIG.VERIFICATION_PREFIX).toBe('_verify');
      expect(CONFIG.TOKEN_EXPIRY_HOURS).toBe(72);
      expect(CONFIG.MAX_RETRIES).toBe(3);
      expect(typeof CONFIG.RETRY_DELAY_MS).toBe('number');
      expect(typeof CONFIG.DNS_TIMEOUT_MS).toBe('number');
      expect(CONFIG.MIN_NAMESERVERS_VERIFIED).toBe(1);
    });
  });
});
