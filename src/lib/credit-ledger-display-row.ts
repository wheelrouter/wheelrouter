export function toCreditLedgerDisplayRow(row: {
  id: string;
  type: string;
  description: string | null;
  amount_micro_usd: number;
  created_at: string;
}) {
  return {
    id: row.id,
    type: row.type,
    description: row.description,
    amountMicroUsd: row.amount_micro_usd,
    createdAt: row.created_at,
  };
}
