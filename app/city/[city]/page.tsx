import { CityHotels } from './CityHotels'
import { readCityHotels, readMeta } from '@/lib/data/build-time'

export function generateStaticParams(): Array<{ city: string }> {
  // 從 meta.cityCounts 取得，不硬寫 22 縣市常數。硬寫會與 pipeline 的
  // districts.ts::CITIES 形成第二個真實來源，兩份清單遲早不一致。
  return Object.keys(readMeta().cityCounts).map((city) => ({ city }))
}

export default async function CityPage({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params
  const decoded = decodeURIComponent(city)

  return <CityHotels city={decoded} hotels={readCityHotels(decoded)} />
}
