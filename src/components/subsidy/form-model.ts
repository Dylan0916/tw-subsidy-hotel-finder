import type { NightBreakdown } from '@/lib/subsidy/calc'
import { BIRTHDAY_WINDOW, EXCLUDED_RANGES, WEEKDAY_WINDOW } from '@/lib/subsidy/eligible-nights'
import { formatWindow } from '@/lib/subsidy/format-window'
import { parseNightlyRate } from '@/lib/subsidy/rate'
import { calcStaySubsidy } from '@/lib/subsidy/stay'
import { formatExcludedRange } from '@/src/components/subsidy/format-excluded-range'

/** 表單的原始輸入。全部是字串或布林，因為它們直接來自 DOM。 */
export type CalculatorInput = {
  /** <input type="date"> 的值，格式為 YYYY-MM-DD。未填時是空字串。 */
  checkIn: string
  checkOut: string
  /** <input type="number"> 的值。使用者可能輸入 1,800 這種帶千分位的寫法。 */
  nightlyRate: string
  isOffshore: boolean
  hasBirthdayVoucher: boolean
}

/**
 * 要顯示的內容。三種而不是兩種：「還沒填完」與「填完了但這個區間領不到」
 * 對使用者是不同的意思，前者要他繼續填，後者要他換日期。合成一種會讓
 * 畫面在使用者剛打開頁面時就顯示「這個區間領不到」。
 */
export type CalculatorView =
  | { kind: 'incomplete'; message: string }
  | { kind: 'unavailable'; message: string }
  | { kind: 'result'; headline: string; lines: readonly string[]; note: string }

const MISSING_RATE_MESSAGE = '請填入每晚房價，要是大於 0 的整數。'
const ESTIMATE_NOTE =
  '折抵金額依你填入的每晚房價估算。實際房價，以及這家旅宿是否參與活動，一律以旅宿與交通部觀光署官網公告為準。'

/**
 * 住宿晚數上限。獎助最多給付兩晚，超過這個上限的長住不會有更多合格晚數，
 * 只會把 lib/subsidy/eligible-nights.ts 的 listNights 攤平成更多天、算得更久，
 * 且訊息裡的「N 晚不符合平日資格」會出現不合理的大數字。
 */
const MAX_STAY_NIGHTS = 60
const STAY_TOO_LONG_MESSAGE = `住宿長度請控制在 ${MAX_STAY_NIGHTS} 晚以內。`
const MILLISECONDS_PER_NIGHT = 24 * 60 * 60 * 1000

function amount(value: number): string {
  return `${value.toLocaleString('zh-TW')} 元`
}

/**
 * 讓漏掉的 reason 在 typecheck 就爆：switch 窮盡 StaySubsidy 的兩個 reason 後，
 * default 分支的型別會被收斂成 never，之後若 lib 新增第三個 reason，
 * 這裡會編譯失敗，而不是靜靜落入某個既有分支。
 */
function assertNeverReason(reason: never): never {
  throw new Error(`未處理的試算失敗原因: ${String(reason)}`)
}

function noEligibleNightMessage(): string {
  const excluded = EXCLUDED_RANGES.map(formatExcludedRange).join('、')

  return (
    `這個住宿區間沒有可以折抵的晚數。平日住宿獎助只算週日至週四入住的晚數，` +
    `活動期間 ${formatWindow(WEEKDAY_WINDOW)}；生日券獎助的活動期間是 ` +
    `${formatWindow(BIRTHDAY_WINDOW)}。兩個獎助都排除這幾段連假：${excluded}。`
  )
}

function buildNightLine(
  night: Pick<NightBreakdown, 'night' | 'rate' | 'weekdayDiscount' | 'birthdayDiscount' | 'paid'>,
): string {
  const parts: string[] = []

  if (night.weekdayDiscount > 0) {
    parts.push(`平日折抵 ${amount(night.weekdayDiscount)}`)
  }

  if (night.birthdayDiscount > 0) {
    parts.push(`生日券折抵 ${amount(night.birthdayDiscount)}`)
  }

  return `第 ${night.night} 晚：房價 ${amount(night.rate)}，${parts.join('，')}，自付 ${amount(night.paid)}`
}

/**
 * 把 YYYY-MM-DD 解析成本地日曆日的 Date。
 *
 * 不能用 new Date('2026-09-13')：那會被解析成 UTC 午夜，而
 * lib/subsidy/eligible-nights.ts 的 toDateKey 讀的是本地日期
 * （getFullYear、getMonth、getDate）。使用者若在 UTC 以西的時區，整段住宿會
 * 往前挪一天，星期幾跟著錯，折抵金額就錯。這是會算錯金額的路徑。
 */
export function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value)

  if (match === null) {
    return null
  }

  const [, rawYear, rawMonth, rawDay] = match

  if (rawYear === undefined || rawMonth === undefined || rawDay === undefined) {
    return null
  }

  const year = Number(rawYear)
  const month = Number(rawMonth)
  const day = Number(rawDay)
  const date = new Date(year, month - 1, day)

  // 2026-02-31 這種不存在的日期會被 Date 靜靜滾到 3 月 3 日，這裡擋掉。
  // 靜靜滾動的後果是使用者選了一個不存在的日期卻拿到某個真實日期的金額。
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }

  return date
}

export function buildCalculatorView(input: CalculatorInput): CalculatorView {
  const checkIn = parseLocalDate(input.checkIn)
  const checkOut = parseLocalDate(input.checkOut)

  if (checkIn === null || checkOut === null) {
    return { kind: 'incomplete', message: '請選擇入住日與退房日。' }
  }

  if (checkOut.getTime() <= checkIn.getTime()) {
    return { kind: 'incomplete', message: '退房日必須晚於入住日。' }
  }

  const nightsSpan = Math.round((checkOut.getTime() - checkIn.getTime()) / MILLISECONDS_PER_NIGHT)

  if (nightsSpan > MAX_STAY_NIGHTS) {
    return { kind: 'incomplete', message: STAY_TOO_LONG_MESSAGE }
  }

  if (parseNightlyRate(input.nightlyRate) === null) {
    return { kind: 'incomplete', message: MISSING_RATE_MESSAGE }
  }

  const stay = calcStaySubsidy({
    checkIn,
    checkOut,
    nightlyRate: input.nightlyRate,
    isOffshore: input.isOffshore,
    hasBirthdayVoucher: input.hasBirthdayVoucher,
  })

  if (!stay.available) {
    switch (stay.reason) {
      case 'invalid-rate':
        // 這裡走不到，上面已經先用 parseNightlyRate 擋過，但分支仍要寫出來，
        // 讓下面的 exhaustive switch 成立。
        return { kind: 'incomplete', message: MISSING_RATE_MESSAGE }

      case 'no-eligible-night':
        return { kind: 'unavailable', message: noEligibleNightMessage() }

      default:
        return assertNeverReason(stay.reason)
    }
  }

  const lines: string[] = []

  if (stay.basis === 'birthday-only') {
    lines.push(
      `這個區間沒有可給付的平日晚數，只用得到生日券。平日住宿獎助 ${formatWindow(WEEKDAY_WINDOW)}，` +
        `生日券獎助 ${formatWindow(BIRTHDAY_WINDOW)}，所以 12 月只剩生日券。`,
    )
  }

  for (const night of stay.breakdown.nights) {
    lines.push(buildNightLine(night))
  }

  if (stay.nights.unusedQualifyingNights > 0) {
    lines.push(
      `另有 ${stay.nights.unusedQualifyingNights.toLocaleString('zh-TW')} 晚符合平日資格但領不到：` +
        `平日住宿獎助每人最多兩晚，而且那兩晚必須連續入住。`,
    )
  }

  if (stay.nights.ineligibleNights > 0) {
    lines.push(
      `這個區間有 ${stay.nights.ineligibleNights.toLocaleString('zh-TW')} 晚不符合平日資格，可能是週五、週六、連假，或落在活動期間外。`,
    )
  }

  return {
    kind: 'result',
    headline: `最多可折抵 ${amount(stay.breakdown.totalDiscount)}，自付 ${amount(stay.breakdown.totalPaid)}`,
    lines,
    note: ESTIMATE_NOTE,
  }
}
