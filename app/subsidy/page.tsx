import Link from 'next/link'
import { ApprovedPlatforms } from '@/components/ApprovedPlatforms'
import { OfficialAnnouncementLink } from '@/components/OfficialLink'
import { ProgrammeRules } from '@/components/ProgrammeRules'
import { readMeta } from '@/lib/data/build-time'
import { birthdayPhase, weekdayPhase } from '@/lib/subsidy/phase'

export const metadata = {
  title: '補助規則與試算 | 平日住宿補助旅宿地圖',
  description: '2026 年平日住宿及生日券獎助活動的規則、核定訂房平台，以及折抵試算。',
}

/**
 * 讓漏掉的狀態在 typecheck 就爆：switch 窮盡所有 ProgrammePhase 後，
 * default 分支的 phase 型別會被收斂成 never，之後若新增第四個狀態，
 * 這裡會編譯失敗，而不是靜靜落入某個既有分支。
 */
function assertNeverPhase(phase: never): never {
  throw new Error(`未處理的活動階段: ${String(phase)}`)
}

function phaseLabel(phase: ReturnType<typeof weekdayPhase>): string {
  switch (phase) {
    case 'not-started':
      return '尚未開始'

    case 'ended':
      return '已結束'

    case 'running':
      return '進行中'

    default:
      return assertNeverPhase(phase)
  }
}

export default function SubsidyPage() {
  const meta = readMeta()
  const now = new Date()

  return (
    <main>
      <h1>補助規則</h1>
      <p>
        平日住宿獎助：{phaseLabel(weekdayPhase(now))}　生日券獎助：
        {phaseLabel(birthdayPhase(now))}
      </p>
      <p>
        本站不對任何一家旅宿的補助資格做保證。是否參與活動、實際能不能折抵，
        請以交通部觀光署官網公告為準。
      </p>
      <OfficialAnnouncementLink />

      <ProgrammeRules />
      <ApprovedPlatforms />

      <p>
        目前收錄 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿。
        <Link href="/">到地圖上找旅宿</Link>
      </p>
    </main>
  )
}
