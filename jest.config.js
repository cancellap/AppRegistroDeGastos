module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: {
    '^react-native-reanimated$': '<rootDir>/__mocks__/react-native-reanimated.ts',
    '^react-native-worklets$': '<rootDir>/__mocks__/react-native-worklets.ts',
    '^expo-sqlite$': '<rootDir>/__mocks__/expo-sqlite.tsx',
    '^expo-notifications$': '<rootDir>/__mocks__/expo-notifications.ts',
    '^@/global\\.css$': '<rootDir>/__mocks__/styleMock.js',
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
    '^@/(components|constants|hooks|types)(.*)$': '<rootDir>/src/$1$2',
    '^@/(.*)$': '<rootDir>/app/$1',
  },
  testPathIgnorePatterns: ['/node_modules/', '/\.expo/'],
};