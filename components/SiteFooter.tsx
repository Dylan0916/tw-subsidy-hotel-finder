import Link from 'next/link'

function formatScrapedAt(scrapedAt: string): string {
  const date = new Date(scrapedAt)

  if (Number.isNaN(date.getTime())) {
    return '時間不明'
  }

  return date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
}

export function SiteFooter({ scrapedAt }: { scrapedAt: string }) {
  return (
    <footer>
      <p>
        本站為非官方整理，一切以交通部觀光署官網公告為準。資料每日更新，可能與官網
        有一日落差。
      </p>
      <p>資料抓取時間：{formatScrapedAt(scrapedAt)}</p>
      <p>
        <Link href="/about">資料來源與授權</Link>{' '}
        <Link href="/subsidy">補助規則</Link>
      </p>
    </footer>
  )
}
