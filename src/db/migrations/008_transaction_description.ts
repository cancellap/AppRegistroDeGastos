import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '008_transaction_description';

export async function up(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('ALTER TABLE transactions ADD COLUMN description TEXT;');
}
