import { BIRTHDAY_WINDOW, EXCLUDED_RANGES, WEEKDAY_WINDOW } from '@/lib/subsidy/eligible-nights'
import { formatDate, formatWindow } from '@/lib/subsidy/format-window'

type ExcludedRange = { readonly start: string; readonly end: string; readonly label: string }

/**
 * 把一筆排除連假格式化成頁面顯示用的文字，直接從 EXCLUDED_RANGES 推導。
 * EXCLUDED_RANGES 同時也是 isEligibleNight 判斷資格用的那份資料，官方調整
 * 連假日期時這裡會自動跟著變，不會出現頁面顯示與判斷邏輯各講各的情況。
 */
function formatExcludedRange(range: ExcludedRange): string {
  return `${formatDate(range.start, false)} 至 ${formatDate(range.end, false)}（${range.label}）`
}

function WeekdayRules() {
  return (
    <section>
      <h3>平日住宿獎助</h3>
      <p>活動期間 {formatWindow(WEEKDAY_WINDOW)}。</p>
      <ul>
        <li>一般地區：第 1 晚最多折 800 元、第 2 晚最多折 1,200 元</li>
        <li>離島地區：第 1 晚最多折 1,000 元、第 2 晚最多折 1,500 元</li>
        <li>每人最多兩晚，且兩晚必須連續入住</li>
      </ul>
    </section>
  )
}

function BirthdayRules() {
  return (
    <section>
      <h3>生日券獎助</h3>
      <p>活動期間 {formatWindow(BIRTHDAY_WINDOW)}，需中籤。</p>
      <ul>
        <li>每人限一晚，最多折 1,200 元</li>
        <li>不限生日當月使用</li>
        <li>
          活動期間比平日住宿長一個月，所以 12 月只有生日券可用，平日住宿已經結束
        </li>
      </ul>
    </section>
  )
}

function CommonLimits() {
  const excludedRanges = EXCLUDED_RANGES.map(formatExcludedRange).join('、')

  return (
    <section>
      <h3>共同限制</h3>
      <ul>
        <li>限平日，也就是週日至週四入住的晚數</li>
        <li>
          不含以下連續假期，平日住宿與生日券兩個獎助皆適用：{excludedRanges}
        </li>
        <li>每人身分證號限參與各活動一次</li>
        <li>同一房同一晚的折抵總額不得超過該晚實際房價</li>
      </ul>
    </section>
  )
}

export function ProgrammeRules() {
  return (
    <section>
      <h2>獎助辦法與限制</h2>
      <WeekdayRules />
      <BirthdayRules />
      <CommonLimits />
    </section>
  )
}
