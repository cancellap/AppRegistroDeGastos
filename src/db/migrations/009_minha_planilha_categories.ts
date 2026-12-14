import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '009_minha_planilha_categories';

/**
 * Conjunto "Minha planilha". Os valores são fixos nesta versão da migração,
 * independentes do catálogo da UI, para que uma mudança futura no catálogo não
 * altere o que já foi aplicado.
 */
export const MINHA_PLANILHA_CATEGORIES = [
  { name: 'Transporte', icon: 'car', color: '#2563EB' },
  { name: 'Necessidades', icon: 'cart', color: '#EA580C' },
  { name: 'Celular', icon: 'tag', color: '#9333EA' },
  { name: 'Cabelo', icon: 'heart', color: '#DB2777' },
  { name: 'Inglês', icon: 'book', color: '#CA8A04' },
  { name: 'Outros', icon: 'tag', color: '#6B7280' },
  { name: 'Mensalidades', icon: 'tag', color: '#DC2626' },
  { name: 'Lazer', icon: 'gift', color: '#16A34A' },
  { name: 'Poupança', icon: 'tag', color: '#16A34A' },
  { name: 'Parcelas', icon: 'cart', color: '#DC2626' },
  { name: 'Internet Casa', icon: 'house', color: '#2563EB' },
] as const;

// Mesma regra de categories.ts: ignora maiúsculas e espaços nas pontas, mas
// mantém os acentos ("Avó" e "Avô" continuam diferentes).
function foldName(value: string): string {
  return value.trim().normalize('NFC').toLowerCase();
}

/**
 * Adiciona ao fim da lista as categorias do conjunto que ainda não existem.
 * Uma categoria com o mesmo nome, ativa ou arquivada, nunca é duplicada nem
 * alterada.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ name: string }>('SELECT name FROM categories');
  const existing = new Set(rows.map((row) => foldName(row.name)));

  for (const category of MINHA_PLANILHA_CATEGORIES) {
    const folded = foldName(category.name);
    if (existing.has(folded)) continue;
    existing.add(folded);
    await db.runAsync(
      `INSERT INTO categories (name, icon, color, category_order)
       VALUES (?, ?, ?, COALESCE((SELECT MAX(category_order) + 1 FROM categories), 1))`,
      category.name,
      category.icon,
      category.color,
    );
  }
}
