export function assertIsolatedTestDatabase(testUrl: string | undefined, applicationUrl?: string): string {
  if (!testUrl) throw new Error('TEST_DATABASE_URL is required. Use npm run test:isolated.');
  const test = new URL(testUrl);
  if (!['postgresql:', 'postgres:'].includes(test.protocol)
    || !['localhost', '127.0.0.1', '[::1]'].includes(test.hostname)
    || !/^\/jaazex_erp_test_[a-z0-9_]+$/.test(test.pathname)
    || (test.searchParams.get('schema') || 'public') !== 'public') {
    throw new Error('Tests require a local, dedicated jaazex_erp_test_* database using the public schema.');
  }
  if (applicationUrl && new URL(applicationUrl).pathname === test.pathname) {
    throw new Error('The test database must differ from the application database.');
  }
  return testUrl;
}
