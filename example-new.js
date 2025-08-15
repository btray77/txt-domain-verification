const {
  generateVerificationCode,
  verifyDomain,
  generateSecureToken,
  normalizeDomain,
  CONFIG,
} = require('./src/index');

async function demonstrateNewAPI() {
  console.log('=== Production-Ready Domain Verification ===\n');

  // Configuration
  const secret = 'your-super-secret-key-here';
  const userId = 'user_12345';
  const domain = 'example.com';
  const businessName = 'AcmeCorp';

  try {
    // 1. Generate secure verification code
    console.log('1. Generating verification code...');
    const verificationCode = generateVerificationCode(
      domain,
      secret,
      userId,
      businessName,
      '{{businessName}} Verification Token: {{token}}'
    );

    console.log('Generated verification code:');
    console.log(`- Token: ${verificationCode.token}`);
    console.log(`- Formatted: ${verificationCode.formattedString}`);
    console.log(`- Domain: ${verificationCode.domain}`);
    console.log(`- Expires: ${verificationCode.expiresAt.toISOString()}`);
    console.log(`- Instructions:\n${verificationCode.instructions}`);
    console.log(
      `- DNS Record: ${verificationCode.verificationRecord.name} = ${verificationCode.verificationRecord.value}\n`
    );

    // 2. Demonstrate domain normalization
    console.log('2. Domain normalization examples:');
    const domainsToNormalize = [
      'EXAMPLE.COM',
      '  example.com  ',
      'example.com.',
      'www.example.com',
      'sub.EXAMPLE.com.',
    ];

    domainsToNormalize.forEach((domain) => {
      console.log(`  "${domain}" -> "${normalizeDomain(domain)}"`);
    });
    console.log();

    // 3. Demonstrate secure token generation
    console.log('3. Secure token generation:');
    const token1 = generateSecureToken(secret, userId, domain);
    const token2 = generateSecureToken(secret, userId, domain);
    const token3 = generateSecureToken(secret, 'different_user', domain);

    console.log(
      `- Same inputs: ${token1 === token2 ? 'Consistent' : 'Inconsistent'}`
    );
    console.log(
      `- Different user: ${token1 === token3 ? 'Same' : 'Different'}`
    );
    console.log();

    // 4. Show configuration
    console.log('4. Configuration:');
    console.log(`- Verification prefix: ${CONFIG.VERIFICATION_PREFIX}`);
    console.log(`- Token expiry: ${CONFIG.TOKEN_EXPIRY_HOURS} hours`);
    console.log(`- Max retries: ${CONFIG.MAX_RETRIES}`);
    console.log(`- Retry delay: ${CONFIG.RETRY_DELAY_MS}ms`);
    console.log(`- DNS timeout: ${CONFIG.DNS_TIMEOUT_MS}ms`);
    console.log(`- Min nameservers: ${CONFIG.MIN_NAMESERVERS_VERIFIED}`);
    console.log();

    // 5. Demonstrate verification (this would fail in real usage without actual DNS setup)
    console.log('5. Verification process (simulated):');
    console.log('Note: This would query authoritative nameservers directly');
    console.log('and provide detailed propagation status information.');
    console.log('In a real scenario, you would:');
    console.log('1. Add the TXT record to your DNS');
    console.log('2. Wait for propagation (usually 5-60 minutes)');
    console.log('3. Call verifyDomain() to check status');
    console.log('4. Get detailed results including partial propagation status');
  } catch (error) {
    console.error('Error:', error.message);
  }
}

// Run the demonstration
demonstrateNewAPI().catch(console.error);
