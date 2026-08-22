/**
 * 把任意輸入轉成可用於試算的每晚房價，不合用就回傳 null。
 *
 * 這個邊界是必要的，因為 priceLow 的型別是 number | null，實測 4 家是 null、
 * 另 4 家是 0。把 null 直接餵進 calcSubsidy 會靜靜算出折抵 0 元而不是 NaN，
 * 畫面上看不出那是壞資料。
 *
 * 0 一律當成未公告而非免費而拒絕，理由同上：當成 0 元會讓它靜靜落進任何
 * 低價區間或算出 0 元折抵，看不出那是資料缺漏。
 *
 * 呼叫端有四處：試算器、卡片、詳細頁、房價篩選。擋在這裡一次，比四個地方
 * 各自小心可靠。
 */
export function parseNightlyRate(input: unknown): number | null {
  const raw = typeof input === 'string' ? input.replace(/[,\s]/gu, '') : input

  if (typeof raw !== 'number' && typeof raw !== 'string') {
    return null
  }

  if (raw === '') {
    return null
  }

  // 補助金額以元為單位，先無條件捨去小數再檢查正數，
  // 避免 0.5 這種捨去後變成 0 的輸入逃過「拒絕零」的檢查
  const value = Math.floor(Number(raw))

  if (!Number.isFinite(value) || value <= 0) {
    return null
  }

  return value
}
