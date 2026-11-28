const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

// Integracyjne testy muszą korzystać z osobnej bazy, nigdy z development.
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('Wymagane TEST_DATABASE_URL w .env');
const databaseName = new URL(testUrl).pathname.replace(/^\//, '');
if (!databaseName.toLowerCase().includes('test')) {
  throw new Error(`TEST_DATABASE_URL musi wskazywać na bazę zawierającą "test" w nazwie (otrzymano: ${databaseName})`);
}
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testUrl;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration-test-secret-32-characters-minimum';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';
