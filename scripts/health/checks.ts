import type { HotelDetail, Meta } from '../../lib/types'

export const MAX_UNMATCHED_RATIO = 0.05
export const MAX_SHRINK_RATIO = 0.2
export const MAX_MISSING_COORDS_RATIO = 0.05

export type HealthResult = {
  ok: boolean
  failures: string[]
}

/**
 * 資料健康檢查。任一項失敗就不得覆蓋既有資料，
 * 避免政府網站改版或暫時異常時用壞資料蓋掉好資料。
 *
 * 100 筆截斷檢查不在這裡，那個在 crawlQuery 就會直接丟 TruncatedResultError。
 */
export function checkHealth(
  hotels: readonly HotelDetail[],
  previousMeta: Meta | null,
): HealthResult {
  const failures: string[] = []

  if (hotels.length === 0) {
    failures.push('解析出 0 筆旅宿，官網結構可能已變更')

    return { ok: false, failures }
  }

  const unmatched = hotels.filter((hotel) => !hotel.matched).length
  const unmatchedRatio = unmatched / hotels.length

  if (unmatchedRatio > MAX_UNMATCHED_RATIO) {
    const percent = (unmatchedRatio * 100).toFixed(1)
    failures.push(`比對失敗率 ${percent}% 超過上限 ${MAX_UNMATCHED_RATIO * 100}%`)
  }

  // 比對成功卻沒有座標，代表 open data 的經緯度欄位型別或名稱變了。
  // toNullableNumber 只接受 number，格式一變就會靜靜變成 null，
  // 地圖會整個空掉而比對失敗率完全看不出來，所以要單獨守一道。
  const matched = hotels.filter((hotel) => hotel.matched)

  if (matched.length > 0) {
    const missingCoords = matched.filter((hotel) => hotel.lat === null || hotel.lng === null).length
    const missingRatio = missingCoords / matched.length

    if (missingRatio > MAX_MISSING_COORDS_RATIO) {
      const percent = (missingRatio * 100).toFixed(1)
      failures.push(
        `比對成功的旅宿有 ${missingCoords} 家缺少經緯度（${percent}%），超過上限 ${MAX_MISSING_COORDS_RATIO * 100}%，open data 的座標欄位可能已變更`,
      )
    }
  }

  // 第一次執行沒有基準可比，跳過縮減檢查
  if (previousMeta !== null && previousMeta.totalHotels > 0) {
    const shrinkRatio = (previousMeta.totalHotels - hotels.length) / previousMeta.totalHotels

    if (shrinkRatio > MAX_SHRINK_RATIO) {
      const percent = (shrinkRatio * 100).toFixed(1)
      failures.push(
        `旅宿總數從 ${previousMeta.totalHotels} 減少到 ${hotels.length}，減少 ${percent}% 超過上限 ${MAX_SHRINK_RATIO * 100}%`,
      )
    }
  }

  return { ok: failures.length === 0, failures }
}
