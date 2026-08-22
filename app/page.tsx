import { readMeta } from '@/lib/data/build-time'

export default function HomePage() {
  const meta = readMeta()

  return (
    <main>
      <h1>平日住宿補助旅宿</h1>
      <p>共 {meta.totalHotels} 家參與旅宿</p>
    </main>
  )
}
