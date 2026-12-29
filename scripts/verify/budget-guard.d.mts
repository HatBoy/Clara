export interface TaskRow {
  start_time?: string | null;
  end_time?: string | null;
  duration_mins?: number | null;
  all_day?: boolean;
  recurrence_rule?: string | null;
  cancelled_dates?: string[] | null;
}

export interface DayHeadroom {
  day: string;
  loadMin: number;
  /** null = 空日（预算闸豁免，视为无限余量） */
  headroomMin: number | null;
}

export function dayHeadroom(
  rows: readonly TaskRow[],
  opts: { fromDay: string; days: number; budgetMin: number },
): DayHeadroom[];
