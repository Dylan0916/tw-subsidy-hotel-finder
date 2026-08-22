/**
 * 官方表單的縣市清單，順序與官網 select 一致。
 * 使用官方寫法「臺」而非「台」，因為查詢參數必須與官網完全相符。
 */
export const CITIES: readonly string[] = [
  '新北市',
  '臺北市',
  '桃園市',
  '臺中市',
  '臺南市',
  '高雄市',
  '宜蘭縣',
  '新竹縣',
  '苗栗縣',
  '彰化縣',
  '南投縣',
  '雲林縣',
  '嘉義縣',
  '屏東縣',
  '臺東縣',
  '花蓮縣',
  '澎湖縣',
  '基隆市',
  '新竹市',
  '嘉義市',
  '金門縣',
  '連江縣',
]

const OPTION_PATTERN = /o\.value\s*=\s*"([^"]*)"/g
const PLACEHOLDER = '請選擇'

/**
 * getCode.jsp 回傳的是一段 JavaScript，用 `o.value = "礁溪鄉";` 逐一新增 option。
 * 這裡直接抽出這些字串值。
 */
export function parseDistricts(html: string): string[] {
  const names = [...html.matchAll(OPTION_PATTERN)]
    .map((match) => (match[1] ?? '').trim())
    .filter((name) => name !== '' && name !== PLACEHOLDER)

  return [...new Set(names)]
}
