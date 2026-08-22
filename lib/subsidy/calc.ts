/**
 * 折抵試算。規則來源為觀光署活動 Q1-4、Q1-5：
 *
 * 平日住宿獎助：一般地區第 1 晚上限 800、第 2 晚上限 1200；
 *               離島第 1 晚上限 1000、第 2 晚上限 1500。
 *               每人最多兩晚且須連續入住，未連住第 2 晚視為自願放棄。
 * 生日券：上限 1200，每人限使用一晚。
 * 硬上限：同一房同一晚的折抵總額不得超過該晚實際房價。
 *
 * 前置條件（本函式不檢查，呼叫端必須負責）：
 * 1. nights 只能是符合平日資格的晚數（週日至週四，不含國定假日及其連續假期）。
 * 2. 兩晚必須是連續入住的晚數。
 * 本函式只做金額計算，沒有日期參數，無法自行驗證上述兩點。
 */
const WEEKDAY_CAPS_GENERAL: readonly number[] = [800, 1200]
const WEEKDAY_CAPS_OFFSHORE: readonly number[] = [1000, 1500]
const BIRTHDAY_CAP = 1200

export type SubsidyInput = {
  nightlyRate: number
  isOffshore: boolean
  nights: 1 | 2
  hasBirthdayVoucher: boolean
}

export type NightBreakdown = {
  night: 1 | 2
  rate: number
  weekdayDiscount: number
  birthdayDiscount: number
  discount: number
  paid: number
}

export type SubsidyBreakdown = {
  nights: NightBreakdown[]
  totalDiscount: number
  totalPaid: number
}

function buildWeekdayNights(input: SubsidyInput): NightBreakdown[] {
  const caps = input.isOffshore ? WEEKDAY_CAPS_OFFSHORE : WEEKDAY_CAPS_GENERAL
  const nights: NightBreakdown[] = []

  for (let index = 0; index < input.nights; index += 1) {
    const cap = caps[index] ?? 0
    const weekdayDiscount = Math.min(input.nightlyRate, cap)

    nights.push({
      night: (index + 1) as 1 | 2,
      rate: input.nightlyRate,
      weekdayDiscount,
      birthdayDiscount: 0,
      discount: weekdayDiscount,
      paid: input.nightlyRate - weekdayDiscount,
    })
  }

  return nights
}

/** 生日券限一晚，放在剩餘空間最大的那晚以取得最佳折抵；並列時取較早的一晚，總折抵金額不受影響 */
function applyBirthdayVoucher(nights: NightBreakdown[]): NightBreakdown[] {
  let bestIndex = -1
  let bestValue = 0

  nights.forEach((night, index) => {
    const headroom = night.rate - night.weekdayDiscount
    const value = Math.min(BIRTHDAY_CAP, headroom)

    if (value > bestValue) {
      bestValue = value
      bestIndex = index
    }
  })

  if (bestIndex < 0) {
    return nights
  }

  return nights.map((night, index) => {
    if (index !== bestIndex) {
      return night
    }

    const discount = night.weekdayDiscount + bestValue

    return {
      ...night,
      birthdayDiscount: bestValue,
      discount,
      paid: night.rate - discount,
    }
  })
}

export function calcSubsidy(input: SubsidyInput): SubsidyBreakdown {
  const weekdayNights = buildWeekdayNights(input)
  const nights = input.hasBirthdayVoucher ? applyBirthdayVoucher(weekdayNights) : weekdayNights

  const totalDiscount = nights.reduce((sum, night) => sum + night.discount, 0)
  const totalPaid = nights.reduce((sum, night) => sum + night.paid, 0)

  return { nights, totalDiscount, totalPaid }
}
