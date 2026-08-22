import { BIRTHDAY_WINDOW, toDateKey, WEEKDAY_WINDOW } from './eligible-nights'

/**
 * 活動階段。有三個狀態而不是兩個：本站在活動開始之前就會上線
 * （平日住宿 2026-09-01 才開始），所以「還沒開始」是一個真實狀態。
 */
export type ProgrammePhase = 'not-started' | 'running' | 'ended'

/**
 * 階段講的是活動期間，不是某一晚能不能領補助。週六在活動期間內，
 * 階段是 running，只是那一晚不合資格。混淆這兩件事會讓首頁在每個週末
 * 顯示「活動已結束」。
 */
function phaseFor(now: Date, window: { start: string; end: string }): ProgrammePhase {
  const key = toDateKey(now)

  if (key < window.start) {
    return 'not-started'
  }

  if (key > window.end) {
    return 'ended'
  }

  return 'running'
}

export function weekdayPhase(now: Date): ProgrammePhase {
  return phaseFor(now, WEEKDAY_WINDOW)
}

export function birthdayPhase(now: Date): ProgrammePhase {
  return phaseFor(now, BIRTHDAY_WINDOW)
}
