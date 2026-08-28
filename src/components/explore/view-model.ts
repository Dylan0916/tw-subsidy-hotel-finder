import type { Bounds } from '@/lib/filters/bbox'
import { splitByBounds } from '@/lib/filters/bbox'
import type { FilterState } from '@/lib/filters/predicates'
import { applyFilters } from '@/lib/filters/predicates'
import type { IndexEntry } from '@/lib/types'

/**
 * 把「全部資料加篩選條件加地圖範圍」推導成畫面要的四份清單與兩個數字。
 *
 * 這是島嶼裡唯一可以完全用 bun test 測到的推導邏輯，所以刻意抽出來。
 * app.ts 只剩 boot、綁事件、呼叫 render。
 */

export type ExploreView = {
  /** 符合篩選條件的全部旅宿，地圖的 pin 來源 */
  matched: readonly IndexEntry[]
  /** 地圖當前範圍內的旅宿，清單的主要來源 */
  inView: readonly IndexEntry[]
  /** 沒有座標的旅宿，清單底部固定區的來源 */
  withoutCoordinates: readonly IndexEntry[]
  /**
   * 因為房價未公告而被房價區間排除的家數。實測 8 家（4 家 null、4 家 0）。
   * UI 必須把這個數字顯示出來，使用者才有機會發現那是資料問題而不是真的
   * 沒有符合的旅宿。
   */
  excludedForUnknownPrice: number
  /** 篩選前的總家數 */
  total: number
}

/**
 * matched 給地圖、inView 給清單，兩者刻意不同。
 *
 * pin 要把全部符合條件的都加進群聚，縮到全台時群聚的數字才對；清單只顯示
 * 地圖當前範圍內的。若地圖也只餵 inView，縮放時群聚數字會少算，而那個錯誤
 * 看起來像資料錯而不是程式錯。
 *
 * bounds 為 null 時（島嶼剛開機、地圖還沒回報範圍）inView 是全部 matched。
 */
export function deriveExploreView(
  entries: readonly IndexEntry[],
  filters: FilterState,
  bounds: Bounds | null,
): ExploreView {
  const { matched, excludedForUnknownPrice } = applyFilters(entries, filters)
  const { inView, withoutCoordinates } = splitByBounds(matched, bounds)

  return {
    matched,
    inView,
    withoutCoordinates,
    excludedForUnknownPrice,
    total: entries.length,
  }
}
