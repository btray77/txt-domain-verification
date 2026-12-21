const dns = require('dns');
const {
  generateVerificationCode,
  resolveAuthoritativeNameservers,
  verifyDomain,
  CONFIG,
} = require('./index');

// Only the network calls are replaced. jest.spyOn throws if a method does not
// exist, so these tests cannot pass against an API that Node does not have.
const NS1 = '192.0.2.1';
const NS2 = '192.0.2.2';

function dnsError(code) {
  return Object.assign(new Error(`query ${code}`), { code });
}

/**
 * @param zones  domain -> nameserver IPs
 * @param answers  nameserver IP -> TXT strings, or an Error to reject with
 */
function fakeDns(zones, answers) {
  const calls = { txt: [] };
  jest.spyOn(dns.promises, 'resolveNs').mockImplementation(async (domain) => {
    const zone = zones[domain];
    if (!zone) throw dnsError('ENODATA');
    if (zone instanceof Error) throw zone;
    return zone.map((ip) => `ns-${ip}`);
  });
  jest
    .spyOn(dns.promises, 'resolve4')
    .mockImplementation(async (host) => [host.replace('ns-', '')]);
  jest
    .spyOn(dns.promises.Resolver.prototype, 'resolveTxt')
    .mockImplementation(async function (name) {
      const ip = this.getServers()[0];
      calls.txt.push({ ip, name });
      const answer = answers[ip];
      if (answer instanceof Error) throw answer;
      // Long TXT records arrive as several chunks.
      return answer.map((text) => [text.slice(0, 5), text.slice(5)]);
    });
  return calls;
}

const newCode = (issuedAt) =>
  generateVerificationCode(
    'example.com',
    'secret',
    'user1',
    'Acme',
    undefined,
    issuedAt
  );

afterEach(() => jest.restoreAllMocks());

describe('verifyDomain', () => {
  test('verifies when the record is on every nameserver', async () => {
    const code = newCode();
    const calls = fakeDns(
      { 'example.com': [NS1, NS2] },
      { [NS1]: ['other', code.formattedString], [NS2]: [code.formattedString] }
    );

    const result = await verifyDomain('example.com', code);

    expect(result).toMatchObject({
      verified: true,
      expired: false,
      partialPropagation: false,
      totalNameservers: 2,
      successfulQueries: 2,
      failedQueries: 0,
    });
    expect(result.matchingRecords).toEqual([
      { nameserver: NS1, record: code.formattedString },
      { nameserver: NS2, record: code.formattedString },
    ]);
    expect(calls.txt).toEqual([
      { ip: NS1, name: '_verify.example.com' },
      { ip: NS2, name: '_verify.example.com' },
    ]);
  });

  test('accepts the full record value as a string', async () => {
    const code = newCode();
    fakeDns({ 'example.com': [NS1] }, { [NS1]: [code.formattedString] });
    const result = await verifyDomain('example.com', code.formattedString);
    expect(result.verified).toBe(true);
  });

  test('accepts a code that was stored as JSON', async () => {
    const code = JSON.parse(JSON.stringify(newCode()));
    fakeDns({ 'example.com': [NS1] }, { [NS1]: [code.formattedString] });
    expect((await verifyDomain('example.com', code)).verified).toBe(true);
  });

  test('does not verify a record that only contains the value', async () => {
    fakeDns({ 'example.com': [NS1] }, { [NS1]: ['before abc123 after'] });
    expect((await verifyDomain('example.com', 'abc123')).verified).toBe(false);
  });

  test.each([undefined, null, '', '   ', 42, {}])(
    'rejects %p as the expected record',
    async (expected) => {
      const calls = fakeDns(
        { 'example.com': [NS1] },
        { [NS1]: ['undefined', 'null', '', '   ', '42'] }
      );
      await expect(verifyDomain('example.com', expected)).rejects.toThrow(
        TypeError
      );
      expect(calls.txt).toEqual([]);
    }
  );

  test('rejects a code issued for a different domain', async () => {
    const code = newCode();
    fakeDns({ 'other.com': [NS1] }, { [NS1]: [code.formattedString] });
    await expect(verifyDomain('other.com', code)).rejects.toThrow(
      'issued for example.com'
    );
  });

  test('rejects a v1 callback passed as the third argument', async () => {
    fakeDns({ 'example.com': [NS1] }, { [NS1]: ['abc'] });
    await expect(verifyDomain('example.com', 'abc', () => {})).rejects.toThrow(
      'verificationPrefix'
    );
  });

  test('does not verify an expired code', async () => {
    const code = newCode(new Date('2020-01-01T00:00:00Z'));
    fakeDns({ 'example.com': [NS1] }, { [NS1]: [code.formattedString] });
    expect(await verifyDomain('example.com', code)).toMatchObject({
      verified: false,
      expired: true,
    });
  });

  test('applies options.expiresAt to a string value', async () => {
    fakeDns({ 'example.com': [NS1] }, { [NS1]: ['abc123'] });
    const result = await verifyDomain('example.com', 'abc123', undefined, {
      expiresAt: '2020-01-01T00:00:00Z',
    });
    expect(result).toMatchObject({ verified: false, expired: true });
  });

  test('rejects an unreadable expiry instead of ignoring it', async () => {
    fakeDns({ 'example.com': [NS1] }, { [NS1]: ['abc123'] });
    await expect(
      verifyDomain('example.com', 'abc123', undefined, { expiresAt: 'soon' })
    ).rejects.toThrow('expiresAt');
    const { expiresAt, ...code } = newCode();
    expect(expiresAt).toBeInstanceOf(Date);
    await expect(verifyDomain('example.com', code)).rejects.toThrow(
      'expiresAt'
    );
  });

  test('reports partial propagation when one nameserver lacks the record', async () => {
    fakeDns(
      { 'example.com': [NS1, NS2] },
      { [NS1]: ['abc123'], [NS2]: dnsError('ENOTFOUND') }
    );
    expect(await verifyDomain('example.com', 'abc123')).toMatchObject({
      verified: true,
      partialPropagation: true,
      successfulQueries: 2,
      failedQueries: 0,
    });
  });

  test('requires CONFIG.MIN_NAMESERVERS_VERIFIED nameservers to have it', async () => {
    fakeDns(
      { 'example.com': [NS1, NS2] },
      { [NS1]: ['abc123'], [NS2]: ['something else'] }
    );
    const original = CONFIG.MIN_NAMESERVERS_VERIFIED;
    CONFIG.MIN_NAMESERVERS_VERIFIED = 2;
    try {
      expect(await verifyDomain('example.com', 'abc123')).toMatchObject({
        verified: false,
        partialPropagation: true,
      });
    } finally {
      CONFIG.MIN_NAMESERVERS_VERIFIED = original;
    }
  });

  test('does not call a nameserver outage partial propagation', async () => {
    fakeDns(
      { 'example.com': [NS1, NS2] },
      { [NS1]: ['abc123'], [NS2]: dnsError('ETIMEOUT') }
    );
    expect(await verifyDomain('example.com', 'abc123')).toMatchObject({
      verified: true,
      partialPropagation: false,
      successfulQueries: 1,
      failedQueries: 1,
    });
  });

  test.each(['ENOTFOUND', 'ENODATA'])(
    'treats %s as "no record yet", not as a failure',
    async (code) => {
      const calls = fakeDns(
        { 'example.com': [NS1] },
        { [NS1]: dnsError(code) }
      );
      expect(await verifyDomain('example.com', 'abc123')).toMatchObject({
        verified: false,
        partialPropagation: false,
        failedQueries: 0,
      });
      expect(calls.txt).toHaveLength(1);
    }
  );

  test('waits with backoff between attempts when all nameservers fail', async () => {
    const calls = fakeDns(
      { 'example.com': [NS1] },
      { [NS1]: dnsError('ETIMEOUT') }
    );
    const started = Date.now();
    await expect(
      verifyDomain('example.com', 'abc123', undefined, { retryDelay: 40 })
    ).rejects.toThrow(/All nameserver queries failed.*ETIMEOUT/);
    // 40ms + 80ms, minus a little for timer rounding
    expect(Date.now() - started).toBeGreaterThanOrEqual(115);
    expect(calls.txt).toHaveLength(3);
  });

  test('looks up a subdomain at the parent zone nameservers', async () => {
    const calls = fakeDns({ 'example.com': [NS1] }, { [NS1]: ['abc123'] });
    const result = await verifyDomain('a.b.example.com', 'abc123');
    expect(result).toMatchObject({ verified: true, domain: 'a.b.example.com' });
    expect(calls.txt[0].name).toBe('_verify.a.b.example.com');
  });
});

describe('resolveAuthoritativeNameservers', () => {
  test('never falls back to the top-level domain', async () => {
    fakeDns({ com: [NS1] }, {});
    await expect(
      resolveAuthoritativeNameservers('unregistered.com')
    ).rejects.toThrow('Failed to resolve nameservers for unregistered.com');
  });

  test('does not fall back to the parent when the lookup itself fails', async () => {
    fakeDns(
      { 'app.example.com': dnsError('ESERVFAIL'), 'example.com': [NS1] },
      {}
    );
    await expect(
      resolveAuthoritativeNameservers('app.example.com')
    ).rejects.toThrow('ESERVFAIL');
  });
});
