import { describe, expect, it } from 'bun:test'
import {
  countWeekdayNights,
  hasBirthdayEligibleNight,
  isEligibleNight,
} from './eligible-nights'

/** 以本地日曆日建立 Date，避免 UTC 位移讓星期判斷偏一天 */
function day(year: number, month: number, date: number): Date {
  return new Date(year, month - 1, date)
}

describe('isEligibleNight', () => {
  it('should accept a Wednesday inside the weekday programme', () => {
    expect(isEligibleNight(day(2026, 9, 9), 'weekday')).toBe(true)
  })

  it('should reject a Friday', () => {
    expect(isEligibleNight(day(2026, 9, 4), 'weekday')).toBe(false)
  })

  it('should reject a Saturday', () => {
    expect(isEligibleNight(day(2026, 9, 5), 'weekday')).toBe(false)
  })

  it('should accept a Sunday', () => {
    expect(isEligibleNight(day(2026, 9, 6), 'weekday')).toBe(true)
  })

  it('should reject the Sunday inside the Mid-Autumn long weekend', () => {
    expect(isEligibleNight(day(2026, 9, 27), 'weekday')).toBe(false)
  })

  it('should reject the Monday inside the Mid-Autumn long weekend', () => {
    expect(isEligibleNight(day(2026, 9, 28), 'weekday')).toBe(false)
  })

  it('should reject the Sunday inside the National Day long weekend', () => {
    expect(isEligibleNight(day(2026, 10, 11), 'weekday')).toBe(false)
  })

  it('should reject the Sunday inside the Retrocession Day long weekend', () => {
    expect(isEligibleNight(day(2026, 10, 25), 'weekday')).toBe(false)
  })

  it('should reject the Monday inside the Retrocession Day long weekend', () => {
    expect(isEligibleNight(day(2026, 10, 26), 'weekday')).toBe(false)
  })

  it('should accept the last night of the weekday programme', () => {
    expect(isEligibleNight(day(2026, 11, 30), 'weekday')).toBe(true)
  })

  it('should reject a weekday after the weekday programme has ended', () => {
    expect(isEligibleNight(day(2026, 12, 2), 'weekday')).toBe(false)
  })

  it('should reject a weekday before the weekday programme starts', () => {
    expect(isEligibleNight(day(2026, 8, 31), 'weekday')).toBe(false)
  })

  it('should accept for the birthday programme a weekday the weekday programme has ended before', () => {
    expect(isEligibleNight(day(2026, 12, 2), 'birthday')).toBe(true)
  })

  it('should reject for the birthday programme a day before its later start date', () => {
    expect(isEligibleNight(day(2026, 9, 9), 'birthday')).toBe(false)
  })

  it('should accept the first night of the birthday programme', () => {
    expect(isEligibleNight(day(2026, 9, 10), 'birthday')).toBe(true)
  })

  it('should accept the last night of the birthday programme', () => {
    expect(isEligibleNight(day(2026, 12, 31), 'birthday')).toBe(true)
  })

  it('should reject the Sunday inside the Constitution Day long weekend for the birthday programme', () => {
    expect(isEligibleNight(day(2026, 12, 27), 'birthday')).toBe(false)
  })
})

describe('countWeekdayNights', () => {
  it('should pay only two of four qualifying nights', () => {
    // 9/6 週日入住、9/10 週四退房：住 9/6、9/7、9/8、9/9 四晚，全部合格
    const result = countWeekdayNights(day(2026, 9, 6), day(2026, 9, 10))

    expect(result.qualifyingNights).toBe(4)
    expect(result.payableNights).toBe(2)
    expect(result.ineligibleNights).toBe(0)
    expect(result.unusedQualifyingNights).toBe(2)
  })

  it('should pay one night when qualifying nights are split by a weekend', () => {
    // 9/3 週四入住、9/7 週一退房：住 9/3 合格、9/4 週五與 9/5 週六不合格、9/6 週日合格
    // 合格 2 晚但最長連續段是 1，所以只給付 1 晚
    const result = countWeekdayNights(day(2026, 9, 3), day(2026, 9, 7))

    expect(result.qualifyingNights).toBe(2)
    expect(result.payableNights).toBe(1)
    expect(result.ineligibleNights).toBe(2)
    expect(result.unusedQualifyingNights).toBe(1)
  })

  it('should pay nothing for a weekend-only stay', () => {
    // 9/4 週五入住、9/6 週日退房：住 9/4 週五、9/5 週六，兩晚都不合格
    const result = countWeekdayNights(day(2026, 9, 4), day(2026, 9, 6))

    expect(result.qualifyingNights).toBe(0)
    expect(result.payableNights).toBe(0)
    expect(result.ineligibleNights).toBe(2)
    expect(result.unusedQualifyingNights).toBe(0)
  })

  it('should treat a long weekend as breaking consecutiveness', () => {
    // 9/24 週四入住、9/29 週二退房，住 5 晚：9/24 週四合格，
    // 9/25 至 9/28 四晚全在中秋連假內。退房日 9/29 不算一晚。
    const result = countWeekdayNights(day(2026, 9, 24), day(2026, 9, 29))

    expect(result.qualifyingNights).toBe(1)
    expect(result.payableNights).toBe(1)
    expect(result.ineligibleNights).toBe(4)
    expect(result.unusedQualifyingNights).toBe(0)
  })

  it('should count a single qualifying night', () => {
    const result = countWeekdayNights(day(2026, 9, 9), day(2026, 9, 10))

    expect(result.qualifyingNights).toBe(1)
    expect(result.payableNights).toBe(1)
    expect(result.unusedQualifyingNights).toBe(0)
  })

  it('should return all zeros when checkout is not after checkin', () => {
    const result = countWeekdayNights(day(2026, 9, 9), day(2026, 9, 9))

    expect(result.qualifyingNights).toBe(0)
    expect(result.payableNights).toBe(0)
    expect(result.ineligibleNights).toBe(0)
    expect(result.unusedQualifyingNights).toBe(0)
  })

  it('should return all zeros when checkout precedes checkin', () => {
    const result = countWeekdayNights(day(2026, 9, 10), day(2026, 9, 9))

    expect(result.payableNights).toBe(0)
  })

  it('should exclude nights outside the programme window', () => {
    // 11/29 週日入住、12/2 週三退房：11/29、11/30 在期間內且合格，
    // 12/1 週二在期間外
    const result = countWeekdayNights(day(2026, 11, 29), day(2026, 12, 2))

    expect(result.qualifyingNights).toBe(2)
    expect(result.payableNights).toBe(2)
    expect(result.ineligibleNights).toBe(1)
  })
})

describe('hasBirthdayEligibleNight', () => {
  it('should accept a December weekday the weekday programme no longer covers', () => {
    expect(hasBirthdayEligibleNight(day(2026, 12, 2), day(2026, 12, 3))).toBe(true)
  })

  it('should reject a weekend-only stay', () => {
    expect(hasBirthdayEligibleNight(day(2026, 12, 4), day(2026, 12, 6))).toBe(false)
  })

  it('should reject a stay entirely before the birthday programme starts', () => {
    expect(hasBirthdayEligibleNight(day(2026, 9, 7), day(2026, 9, 10))).toBe(false)
  })

  it('should reject a stay entirely after the birthday programme ends', () => {
    expect(hasBirthdayEligibleNight(day(2027, 1, 4), day(2027, 1, 6))).toBe(false)
  })

  it('should accept when only one night in a longer stay qualifies', () => {
    // 12/25 五、12/26 六、12/27 日都在連假內，12/28 週一合格
    expect(hasBirthdayEligibleNight(day(2026, 12, 25), day(2026, 12, 29))).toBe(true)
  })
})
