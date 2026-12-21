const dns = require('dns');
const { verifyDomain } = require('./index');

// Makes real DNS queries, so it only runs with "npm run test:live".
const describeLive = process.env.LIVE_DNS ? describe : describe.skip;

describeLive('verifyDomain against real DNS', () => {
  let record;

  beforeAll(async () => {
    const records = await dns.promises.resolveTxt('_dmarc.google.com');
    record = records[0].join('');
  });

  test('finds a record that exists', async () => {
    const result = await verifyDomain('google.com', record, '_dmarc');
    expect(result.verified).toBe(true);
  });

  test('does not accept part of a record', async () => {
    const result = await verifyDomain('google.com', 'v=DMARC1', '_dmarc');
    expect(result.verified).toBe(false);
  });

  test('handles a subdomain with no nameservers of its own', async () => {
    const result = await verifyDomain('www.google.com', 'not-there');
    expect(result.verified).toBe(false);
    expect(result.successfulQueries).toBeGreaterThan(0);
  });
});
