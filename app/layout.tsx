import type { ReactNode } from 'react'
import { SiteFooter } from '@/components/SiteFooter'
import { readMeta } from '@/lib/data/build-time'
import './globals.css'

export const metadata = {
  title: '平日住宿補助旅宿地圖',
  description: '交通部觀光署 115 年平日住宿及生日券獎助活動的參與旅宿，可用地圖與條件篩選。',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const meta = readMeta()

  return (
    <html lang="zh-Hant-TW">
      <body>
        {children}
        <SiteFooter scrapedAt={meta.scrapedAt} />
      </body>
    </html>
  )
}
