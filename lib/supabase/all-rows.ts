// The database returns at most 1,000 rows per request and says nothing when it
// leaves some out. Any list that grows with days × activities goes through here,
// or someone with a dozen daily activities loses part of their calendar.
//
//   const { data } = await allRows((from, to) =>
//     supabase.from("x").select("…").order("scheduled_for").order("id").range(from, to));
//
// The order must be complete (end with a unique column), or a row on the edge
// between two pages can be skipped or repeated.

export const ROWS_PER_REQUEST = 1000;

export async function allRows<T, E>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>
): Promise<{ data: T[] | null; error: E | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += ROWS_PER_REQUEST) {
    const { data, error } = await page(from, from + ROWS_PER_REQUEST - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < ROWS_PER_REQUEST) return { data: rows, error: null };
  }
}
