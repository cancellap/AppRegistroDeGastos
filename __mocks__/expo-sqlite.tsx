import React from 'react';

const database = {
  execAsync: jest.fn(async () => undefined),
  getAllAsync: jest.fn(async () => [
    { id: 1, name: 'Alimentação' },
    { id: 2, name: 'Transporte' },
  ]),
  getFirstAsync: jest.fn(async () => null),
  runAsync: jest.fn(async () => undefined),
};

export const SQLiteProvider = ({
  children,
  onInit,
}: {
  children: React.ReactNode;
  onInit?: (db: typeof database) => Promise<void>;
}) => {
  React.useEffect(() => {
    void onInit?.(database);
  }, [onInit]);
  return <>{children}</>;
};

export const useSQLiteContext = () => database;
export type SQLiteDatabase = typeof database;
