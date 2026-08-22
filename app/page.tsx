import Link from 'next/link'
import { readMeta } from '@/lib/data/build-time'
import { BIRTHDAY_WINDOW, WEEKDAY_WINDOW } from '@/lib/subsidy/eligible-nights'
import { formatDate } from '@/lib/subsidy/format-window'
import { birthdayPhase, weekdayPhase } from '@/lib/subsidy/phase'

export default function HomePage() {
  const meta = readMeta()
  const now = new Date()
  const notStarted = weekdayPhase(now) === 'not-started' && birthdayPhase(now) === 'not-started'
  const bothEnded = weekdayPhase(now) === 'ended' && birthdayPhase(now) === 'ended'
  const cities = Object.entries(meta.cityCounts)

  return (
    <main>
      <h1>平日住宿補助旅宿</h1>
      <p>共 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿。</p>

      {notStarted ? (
        <p>{`活動尚未開始。平日住宿獎助 ${formatDate(WEEKDAY_WINDOW.start, false)} 開始，生日券獎助 ${formatDate(BIRTHDAY_WINDOW.start, false)} 開始。`}</p>
      ) : null}
      {bothEnded ? <p>活動已結束。</p> : null}

      <h2>依縣市瀏覽</h2>
      <ul>
        {cities.map(([city, count]) => (
          <li key={city}>
            <Link href={`/city/${encodeURIComponent(city)}`}>
              {city}（{count.toLocaleString('zh-TW')} 家）
            </Link>
          </li>
        ))}
      </ul>

      <p>
        <Link href="/subsidy">補助規則與試算</Link>
        {' '}
        <Link href="/about">資料來源與授權</Link>
      </p>
    </main>
  )
}
