module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/integration/**/*.test.js'],
  testTimeout: 30000,
  setupFiles: ['<rootDir>/tests/integration/setupEnv.js'],
  verbose: true,
};
