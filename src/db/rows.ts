/**
 * O SQLite não tem tipo booleano: `CASE WHEN ... THEN 1 ELSE 0 END` volta como
 * número. Estas funções convertem na saída do banco, para as telas só verem
 * `true`/`false`.
 */
export type WithArchivedFlag<Row> = Omit<Row, 'categoryArchived'> & { categoryArchived: number };

export function withArchivedFlag<Row extends { categoryArchived: boolean }>(
  row: WithArchivedFlag<Row>,
): Row {
  return { ...row, categoryArchived: row.categoryArchived === 1 } as Row;
}
