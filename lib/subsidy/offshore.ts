/**
 * 離島判定。定義來源為觀光署活動 Q1-5：
 * 「離島地區（指金門縣、連江縣、澎湖縣、屏東縣琉球鄉、臺東縣綠島鄉及蘭嶼鄉）」
 *
 * 必須用 (city, town) 判定。屏東縣只有琉球鄉算，臺東縣只有綠島鄉與蘭嶼鄉算。
 * 判定錯誤會直接算錯折抵金額（第一晚差 200 元、第二晚差 300 元）。
 */
const OFFSHORE_CITIES: ReadonlySet<string> = new Set(['金門縣', '連江縣', '澎湖縣'])

const OFFSHORE_TOWNS: ReadonlySet<string> = new Set([
  '屏東縣|琉球鄉',
  '臺東縣|綠島鄉',
  '臺東縣|蘭嶼鄉',
])

export function isOffshore(city: string, town: string): boolean {
  if (OFFSHORE_CITIES.has(city)) {
    return true
  }

  return OFFSHORE_TOWNS.has(`${city}|${town}`)
}
