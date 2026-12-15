module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^react-native-reanimated$': '<rootDir>/__mocks__/react-native-reanimated.ts',
    '^react-native-worklets$': '<rootDir>/__mocks__/react-native-worklets.ts',
    '^expo-sqlite$': '<rootDir>/__mocks__/expo-sqlite.tsx',
    '^expo-notifications$': '<rootDir>/__mocks__/expo-notifications.ts',
    '^@/app/global\\.css$': '<rootDir>/__mocks__/styleMock.js',
    '^@/app/(.*)$': '<rootDir>/app/$1',
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testPathIgnorePatterns: ['/node_modules/', '/\.expo/'],
};
