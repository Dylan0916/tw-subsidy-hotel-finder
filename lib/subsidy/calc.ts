/**
 * 折抵試算。規則來源為觀光署活動 Q1-4、Q1-5：
 *
 * 平日住宿獎助：一般地區第 1 晚上限 800、第 2 晚上限 1200；
 *               離島第 1 晚上限 1000、第 2 晚上限 1500。
 *               每人最多兩晚且須連續入住，未連住第 2 晚視為自願放棄。
 * 生日券：上限 1200，每人限使用一晚。
 * 硬上限：同一房同一晚的折抵總額不得超過該晚實際房價。
 *
 * 前置條件 1、2、4 本函式無法檢查，呼叫端必須負責。前置條件 3 本函式會擋下並拋錯。
 *
 * 1. nights 只能是符合平日資格的晚數（週日至週四，不含國定假日及其連續假期）。
 * 2. 兩晚必須是連續入住的晚數。
 *    本函式只做金額計算，沒有日期參數，無法自行驗證這兩點。
 * 3. nightlyRate 必須是正數。非正數會拋錯，因為靜靜算出 0 元折抵比拋錯更難發現。
 * 4. hasBirthdayVoucher 為 true 時，該住宿區間必須先通過
 *    `lib/subsidy/eligible-nights.ts` 的 `hasBirthdayEligibleNight(checkIn, checkOut)`。
 *    兩個獎助的活動期間不同（平日 2026-09-01 至 11-30、生日券 2026-09-10 至
 *    12-31），呼叫端若不分辨，12 月的平日住宿會被錯誤地套上
 *    `min(nightlyRate, 800)` 的平日折抵，而那時平日住宿已經結束。
 *    「零個平日晚數、但有一張生日券」的情境（實測活動期間有 22 個晚上屬於此類，
 *    全部落在 12 月）請改用 `calcBirthdayOnly`，不要硬傳 `nights: 1` 給本函式，
 *    否則會多算一筆平日折抵。分辨兩個活動期間、決定呼叫哪個函式的邏輯已收在
 *    `lib/subsidy/stay.ts` 的 `calcStaySubsidy`。
 *
 * `payableNights === 0` 的情況必須由呼叫端短路，永遠不會傳進這裡：
 * `nights` 的型別是 `1 | 2`，編譯期已經排除 0，這裡只是把這件事寫清楚。
 */
export const WEEKDAY_CAPS_GENERAL: readonly number[] = [800, 1200]
export const WEEKDAY_CAPS_OFFSHORE: readonly number[] = [1000, 1500]
export const BIRTHDAY_CAP = 1200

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
  // 非正數房價視為程式錯誤而非使用者輸入錯誤。使用者輸入應先經過
  // parseNightlyRate，UI 永不以 null 或 0 呼叫這裡。
  if (!Number.isFinite(input.nightlyRate) || input.nightlyRate <= 0) {
    throw new Error(`nightlyRate 必須是正數，收到 ${input.nightlyRate}`)
  }

  const weekdayNights = buildWeekdayNights(input)
  const nights = input.hasBirthdayVoucher ? applyBirthdayVoucher(weekdayNights) : weekdayNights

  const totalDiscount = nights.reduce((sum, night) => sum + night.discount, 0)
  const totalPaid = nights.reduce((sum, night) => sum + night.paid, 0)

  return { nights, totalDiscount, totalPaid }
}

/**
 * 只有生日券可用的情境。實測活動期間有 22 個晚上屬於此類，全部落在 12 月，
 * 因為平日住宿 11/30 結束而生日券 12/31 才結束。
 *
 * 不能用 calcSubsidy 表達：它的 nights 型別是 1 | 2 且一定會算平日折抵，
 * 所以「零個平日晚數、但有一張生日券」在那個介面裡沒有寫法。硬傳 nights: 1
 * 會多算一筆 12 月領不到的平日折抵。
 */
export function calcBirthdayOnly(nightlyRate: number): SubsidyBreakdown {
  if (!Number.isFinite(nightlyRate) || nightlyRate <= 0) {
    throw new Error(`nightlyRate 必須是正數，收到 ${nightlyRate}`)
  }

  const birthdayDiscount = Math.min(nightlyRate, BIRTHDAY_CAP)

  const night: NightBreakdown = {
    night: 1,
    rate: nightlyRate,
    weekdayDiscount: 0,
    birthdayDiscount,
    discount: birthdayDiscount,
    paid: nightlyRate - birthdayDiscount,
  }

  return { nights: [night], totalDiscount: birthdayDiscount, totalPaid: night.paid }
}
