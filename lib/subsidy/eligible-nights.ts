/**
 * 判斷某一晚是否符合獎助資格。
 *
 * 這個模組存在的原因：calcSubsidy 只收 nights: 1 | 2，沒有日期參數，
 * 因此無法自行驗證平日與連續入住。呼叫端傳入週五加週六會得到 2,000，
 * 依活動規則實際是 0。
 *
 * 兩個獎助共用「週日至週四」與「排除四個連假」，但活動期間不同，
 * 所以資格判斷必須知道問的是哪一個獎助。
 *
 * 日期一律以本地日曆日理解（年、月、日與星期），不看時間與時區位移。
 * 呼叫端必須傳入以本地時間建構的 Date。臺灣沒有日光節約時間，因此不需處理位移。
 */
export type Programme = 'weekday' | 'birthday'

/** 平日住宿獎助：115/9/1 至 11/30 */
export const WEEKDAY_WINDOW = { start: '2026-09-01', end: '2026-11-30' } as const

/** 生日券獎助：115/9/10 至 12/31 */
export const BIRTHDAY_WINDOW = { start: '2026-09-10', end: '2026-12-31' } as const

/**
 * 官方公告排除的連假，兩個獎助共用。export 出來給 UI 層（例如
 * components/ProgrammeRules.tsx）推導顯示文字，避免另外維護一份日期清單
 * 造成第二份真實來源。label 是假日名稱，直接放進資料而不是行末註解，
 * 因為 UI 層需要在畫面上顯示假日名稱，行末註解無法被程式讀取。
 */
export const EXCLUDED_RANGES: ReadonlyArray<{ start: string; end: string; label: string }> = [
  { start: '2026-09-25', end: '2026-09-28', label: '中秋' },
  { start: '2026-10-09', end: '2026-10-11', label: '國慶' },
  { start: '2026-10-24', end: '2026-10-26', label: '臺灣光復節' },
  { start: '2026-12-25', end: '2026-12-27', label: '行憲紀念日' },
]

/** 每人最多兩晚 */
const MAX_PAYABLE_NIGHTS = 2

/** 以本地日曆日產生可字典序比較的鍵 */
export function toDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

/** 週日至週四合格，週五與週六不合格 */
function isWeekdayByDayOfWeek(date: Date): boolean {
  const dayOfWeek = date.getDay()

  return dayOfWeek >= 0 && dayOfWeek <= 4
}

function isInExcludedRange(key: string): boolean {
  return EXCLUDED_RANGES.some((range) => key >= range.start && key <= range.end)
}

export function isEligibleNight(date: Date, programme: Programme): boolean {
  const window = programme === 'weekday' ? WEEKDAY_WINDOW : BIRTHDAY_WINDOW
  const key = toDateKey(date)

  if (key < window.start || key > window.end) {
    return false
  }

  if (isInExcludedRange(key)) {
    return false
  }

  return isWeekdayByDayOfWeek(date)
}

/**
 * 把住宿區間攤成一晚一天。一晚以其入住日認定，所以退房日不算一晚。
 * checkOut 不晚於 checkIn 時回傳空陣列。
 */
function listNights(checkIn: Date, checkOut: Date): Date[] {
  const nights: Date[] = []
  const cursor = new Date(checkIn.getFullYear(), checkIn.getMonth(), checkIn.getDate())
  const endKey = toDateKey(checkOut)

  while (toDateKey(cursor) < endKey) {
    nights.push(new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()))
    cursor.setDate(cursor.getDate() + 1)
  }

  return nights
}

export type WeekdayNights = {
  /** 區間內符合平日住宿資格的晚數。可能大於 2。 */
  qualifyingNights: number
  /**
   * 獎助實際會給付的晚數：合格晚數中最長連續段的長度，上限 2。
   * 合格但不連續時給付較少，因為活動要求兩晚必須連續入住。
   */
  payableNights: 0 | 1 | 2
  /** 區間內不符資格的晚數（週五、週六、連假、活動期間外） */
  ineligibleNights: number
  /** 合格但因超過兩晚上限或不連續而領不到的晚數 */
  unusedQualifyingNights: number
}

export function countWeekdayNights(checkIn: Date, checkOut: Date): WeekdayNights {
  const nights = listNights(checkIn, checkOut)
  const flags = nights.map((night) => isEligibleNight(night, 'weekday'))

  const qualifyingNights = flags.filter((eligible) => eligible).length
  const ineligibleNights = flags.length - qualifyingNights

  let longestRun = 0
  let currentRun = 0

  for (const eligible of flags) {
    if (eligible) {
      currentRun += 1
      longestRun = Math.max(longestRun, currentRun)
    } else {
      currentRun = 0
    }
  }

  const payableNights = Math.min(longestRun, MAX_PAYABLE_NIGHTS) as 0 | 1 | 2

  return {
    qualifyingNights,
    payableNights,
    ineligibleNights,
    unusedQualifyingNights: qualifyingNights - payableNights,
  }
}

/**
 * 生日券限一晚，所以只要區間內存在任何一晚合格就夠，不需要算連續性。
 */
export function hasBirthdayEligibleNight(checkIn: Date, checkOut: Date): boolean {
  return listNights(checkIn, checkOut).some((night) => isEligibleNight(night, 'birthday'))
}
