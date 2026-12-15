import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '016_app_settings';

/**
 * Preferências do app (Cards 11 a 13), como "mostrar o Livre para gastar no
 * widget". Chave e valor em texto: cada preferência nova não precisa de
 * migração. Fica fora das tabelas de dados do backup e vai num campo próprio.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);
}
