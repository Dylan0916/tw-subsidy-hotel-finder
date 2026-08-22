import { calcBirthdayOnly, calcSubsidy, type SubsidyBreakdown } from './calc'
import { countWeekdayNights, hasBirthdayEligibleNight, type WeekdayNights } from './eligible-nights'
import { parseNightlyRate } from './rate'

export type StayInput = {
  checkIn: Date
  checkOut: Date
  /** 使用者輸入或 IndexEntry.priceLow。非正數與 null 都會回報為無折抵可用。 */
  nightlyRate: unknown
  isOffshore: boolean
  hasBirthdayVoucher: boolean
}

export type StaySubsidy =
  | { available: false; reason: 'no-eligible-night' | 'invalid-rate' }
  | {
      available: true
      /**
       * weekday 代表這次住宿有可給付的平日晚數（生日券若可用會疊加在其上）。
       * birthday-only 代表平日住宿已結束或無合格平日，但生日券仍可用，
       * 實測活動期間有 22 個晚上屬於此類，全部在 12 月。
       */
      basis: 'weekday' | 'birthday-only'
      nights: WeekdayNights
      breakdown: SubsidyBreakdown
    }

/**
 * 住宿區間的折抵試算。這個函式存在的理由是「哪種折抵適用」有四種情況，
 * 而 calcSubsidy 只能表達其中兩種：
 *
 * | 有可給付平日 | 生日券可用 | 適用 |
 * | --- | --- | --- |
 * | 是 | 是 | calcSubsidy(nights, hasBirthdayVoucher: true) |
 * | 是 | 否 | calcSubsidy(nights, hasBirthdayVoucher: false) |
 * | 否 | 是 | calcBirthdayOnly（calcSubsidy 無法表達） |
 * | 否 | 否 | 無折抵 |
 *
 * 把這個 2×2 收在一個有測試的地方，呼叫端就不必各自組一次。
 */
export function calcStaySubsidy(input: StayInput): StaySubsidy {
  const rate = parseNightlyRate(input.nightlyRate)

  if (rate === null) {
    return { available: false, reason: 'invalid-rate' }
  }

  const nights = countWeekdayNights(input.checkIn, input.checkOut)
  const birthdayUsable =
    input.hasBirthdayVoucher && hasBirthdayEligibleNight(input.checkIn, input.checkOut)

  if (nights.payableNights === 0) {
    if (!birthdayUsable) {
      return { available: false, reason: 'no-eligible-night' }
    }

    return {
      available: true,
      basis: 'birthday-only',
      nights,
      breakdown: calcBirthdayOnly(rate),
    }
  }

  return {
    available: true,
    basis: 'weekday',
    nights,
    breakdown: calcSubsidy({
      nightlyRate: rate,
      isOffshore: input.isOffshore,
      nights: nights.payableNights,
      hasBirthdayVoucher: birthdayUsable,
    }),
  }
}
