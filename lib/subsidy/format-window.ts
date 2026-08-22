export type DateWindow = { readonly start: string; readonly end: string }

/** 把 ISO 日期（YYYY-MM-DD）的月、日轉成不補零的顯示格式，可選擇是否帶年份 */
export function formatDate(isoDate: string, includeYear: boolean): string {
  const [year, month, day] = isoDate.split('-')

  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    !Number.isFinite(Number(month)) ||
    !Number.isFinite(Number(day))
  ) {
    throw new Error(`日期格式不正確：${isoDate}`)
  }

  const monthDay = `${Number(month)}/${Number(day)}`

  return includeYear ? `${year}/${monthDay}` : monthDay
}

/**
 * 把活動期間格式化成頁面顯示用的文字，直接從 WEEKDAY_WINDOW / BIRTHDAY_WINDOW
 * 推導，不手打字面日期：這兩個常數是活動期間唯一的真實來源。結束日與起始日
 * 同一年時省略結束日的年份，例如「2026/9/1 至 11/30」。
 */
export function formatWindow(window: DateWindow): string {
  const sameYear = window.start.slice(0, 4) === window.end.slice(0, 4)

  return `${formatDate(window.start, true)} 至 ${formatDate(window.end, !sameYear)}`
}
