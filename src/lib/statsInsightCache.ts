// 统计页「本期小结」单会话内存缓存（纯逻辑，零 React 依赖）
// 失效口径与后端 local_cache 一致：4 小时 TTL 且跨自然日（过零点）失效。

export type InsightRangeDays = 7 | 30 | 90;

export const INSIGHT_CACHE_TTL_MS = 4 * 60 * 60 * 1000;

export type StatsInsightCacheEntry = {
  insight: string;
  generatedAt: string;
  cached: boolean;
};

const memoryCache = new Map<InsightRangeDays, StatsInsightCacheEntry>();

function parseLocalDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** 判定生成时间戳是否在 4 小时 TTL 内且与 now 同自然日。 */
export function isInsightFresh(
  generatedAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  const generated = parseLocalDate(generatedAt);
  if (!generated) return false;
  if (!isSameLocalDay(generated, now)) return false;
  const elapsed = now.getTime() - generated.getTime();
  return elapsed >= 0 && elapsed < INSIGHT_CACHE_TTL_MS;
}

/** 读取单会话内存缓存；过期或跨自然日时自动清除并返回 null。 */
export function getCachedInsight(
  days: InsightRangeDays,
  now: Date = new Date(),
): StatsInsightCacheEntry | null {
  const entry = memoryCache.get(days);
  if (!entry) return null;
  if (!isInsightFresh(entry.generatedAt, now)) {
    memoryCache.delete(days);
    return null;
  }
  return entry;
}

/** 仅当后端返回真实 generatedAt 时写入内存缓存（零数据引导/降级文案不缓存）。 */
export function setCachedInsight(
  days: InsightRangeDays,
  entry: { insight: string; generatedAt: string | null | undefined; cached?: boolean },
): void {
  if (!entry.generatedAt || !parseLocalDate(entry.generatedAt)) return;
  memoryCache.set(days, {
    insight: entry.insight,
    generatedAt: entry.generatedAt,
    cached: Boolean(entry.cached),
  });
}

/** 清理单会话内存缓存（测试用）。 */
export function clearStatsInsightCache(): void {
  memoryCache.clear();
}

/** 格式化真实生成时间：当天显示 HH:mm，跨天回落 MM-DD HH:mm。 */
export function formatInsightTime(
  iso: string | null | undefined,
  now: Date = new Date(),
): string | null {
  const d = parseLocalDate(iso);
  if (!d) return null;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (isSameLocalDay(d, now)) return `${hh}:${mm}`;
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${mo}-${day} ${hh}:${mm}`;
}
