import { describe, expect, it } from 'bun:test'
import { birthdayPhase, weekdayPhase } from './phase'

function day(year: number, month: number, date: number): Date {
  return new Date(year, month - 1, date)
}

describe('weekdayPhase', () => {
  it('should report not started before the opening day', () => {
    expect(weekdayPhase(day(2026, 8, 31))).toBe('not-started')
  })

  it('should report running on the opening day', () => {
    expect(weekdayPhase(day(2026, 9, 1))).toBe('running')
  })

  it('should report running on the closing day', () => {
    expect(weekdayPhase(day(2026, 11, 30))).toBe('running')
  })

  it('should report ended the day after closing', () => {
    expect(weekdayPhase(day(2026, 12, 1))).toBe('ended')
  })

  it('should report running on a weekend inside the window', () => {
    // 階段是關於活動期間，不是關於某一晚是否可領。9/5 是週六。
    expect(weekdayPhase(day(2026, 9, 5))).toBe('running')
  })
})

describe('birthdayPhase', () => {
  it('should report not started before its later opening day', () => {
    expect(birthdayPhase(day(2026, 9, 9))).toBe('not-started')
  })

  it('should report running on its opening day', () => {
    expect(birthdayPhase(day(2026, 9, 10))).toBe('running')
  })

  it('should report running after the weekday programme has ended', () => {
    expect(birthdayPhase(day(2026, 12, 15))).toBe('running')
  })

  it('should report running on the closing day', () => {
    expect(birthdayPhase(day(2026, 12, 31))).toBe('running')
  })

  it('should report ended the day after closing', () => {
    expect(birthdayPhase(day(2027, 1, 1))).toBe('ended')
  })
})
