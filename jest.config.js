/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testMatch: ['**/*.spec.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  moduleNameMapper: {
    '^@nestjs/common$': '<rootDir>/test/__mocks__/@nestjs/common.js',
  },
  collectCoverageFrom: ['lib/**/*.ts', '!lib/index.ts'],
  coverageDirectory: 'coverage',
  clearMocks: true,
};
