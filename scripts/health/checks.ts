import type { HotelDetail, Meta } from '../../lib/types'

export const MAX_UNMATCHED_RATIO = 0.05
export const MAX_SHRINK_RATIO = 0.2
export const MAX_MISSING_COORDS_RATIO = 0.05

/**
 * 鄉鎮層級守門員的觸發門檻。低於此門檻的鄉鎮（例如只有 1、2 家）掉到 0 很可能是
 * 真的沒有旅宿參與了，每天都可能發生，不該被當成異常警報。
 */
export const MIN_TOWN_COUNT_FOR_EMPTY_GATE = 3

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

  // 整體縮減比例守不住單一縣市整個掉到 0 的情況：一個小縣市（例如 22 家）
  // 佔全體不到 1%，總量縮減檢查完全看不出來，但清檔（pruneStaleCityFiles）
  // 會把上次還存在的正確資料永久刪掉，比「舊檔案殘留」更糟。
  // 第一次執行沒有基準可比，跳過這項檢查，與縮減檢查的處理方式一致。
  if (previousMeta !== null) {
    const currentCityCounts: Record<string, number> = {}

    for (const hotel of hotels) {
      currentCityCounts[hotel.city] = (currentCityCounts[hotel.city] ?? 0) + 1
    }

    const emptiedCities = Object.entries(previousMeta.cityCounts).filter(
      ([city, previousCount]) => previousCount > 0 && (currentCityCounts[city] ?? 0) === 0,
    )

    if (emptiedCities.length > 0) {
      const detail = emptiedCities
        .map(([city, previousCount]) => `${city}（原 ${previousCount} 家）`)
        .join('、')
      failures.push(`以下縣市家數掉到 0，可能是暫時性查詢失敗而非真的沒有參與旅宿：${detail}`)
    }
  }

  // 縣市層級的守門員抓不到「單一鄉鎮無聲清空」：官網對某個 (city, town, kind)
  // 回傳 200 但內容是錯誤頁或空表格時，rawCount 與 parsedCount 都是 0，
  // 三個爬取階段的守門員（截斷、掉列、空行政區清單）都不會發現，因為一個
  // 鄉鎮真的沒有參與旅宿本來就合法。該縣市的總數只是小幅下降，遠低於縮減
  // 檢查與上面的縣市守門員的觸發門檻，但 data/city/{city}.json 仍會被覆寫成
  // 少了該鄉鎮的版本。previousMeta.townCounts 在此欄位加入之前產生的
  // meta.json 不會有，缺此欄位時直接跳過，避免把舊資料的缺欄位誤判成異常。
  if (previousMeta !== null && previousMeta.townCounts !== undefined) {
    const currentTownCounts: Record<string, number> = {}

    for (const hotel of hotels) {
      const key = `${hotel.city}|${hotel.town}`
      currentTownCounts[key] = (currentTownCounts[key] ?? 0) + 1
    }

    const emptiedTowns = Object.entries(previousMeta.townCounts).filter(
      ([townKey, previousCount]) =>
        previousCount >= MIN_TOWN_COUNT_FOR_EMPTY_GATE && (currentTownCounts[townKey] ?? 0) === 0,
    )

    if (emptiedTowns.length > 0) {
      const detail = emptiedTowns
        .map(([townKey, previousCount]) => {
          const [city = '', town = ''] = townKey.split('|')
          return `${city}${town}（原 ${previousCount} 家）`
        })
        .join('、')
      failures.push(`以下鄉鎮市區家數掉到 0，可能是暫時性查詢失敗而非真的沒有參與旅宿：${detail}`)
    }
  }

  return { ok: failures.length === 0, failures }
}
