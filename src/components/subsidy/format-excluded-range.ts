import { formatDate } from '@/lib/subsidy/format-window'

export type ExcludedRange = { readonly start: string; readonly end: string; readonly label: string }

/**
 * 把一筆排除連假格式化成頁面顯示用的文字，直接從 EXCLUDED_RANGES 推導。
 * EXCLUDED_RANGES 同時也是 isEligibleNight 判斷資格用的那份資料，官方調整
 * 連假日期時這裡會自動跟著變，不會出現頁面顯示與判斷邏輯各講各的情況。
 */
export function formatExcludedRange(range: ExcludedRange): string {
  return `${formatDate(range.start, false)} 至 ${formatDate(range.end, false)}（${range.label}）`
}
