import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { HotelDetail, IndexEntry, Meta } from '../types'

const DATA_DIR = join(process.cwd(), 'data')

let metaCache: Meta | null = null
let hotelsCache: HotelDetail[] | null = null
let indexCache: IndexEntry[] | null = null

export function readMeta(): Meta {
  if (metaCache === null) {
    metaCache = JSON.parse(readFileSync(join(DATA_DIR, 'meta.json'), 'utf-8')) as Meta
  }

  return metaCache
}

/**
 * 讀取全部縣市詳細檔。回傳順序依檔名排序，讓 generateStaticParams 的輸出穩定，
 * 兩次 build 產生的頁面順序才會一致。
 */
export function readAllHotels(): HotelDetail[] {
  if (hotelsCache === null) {
    const cityDir = join(DATA_DIR, 'city')
    const files = readdirSync(cityDir)
      .filter((name) => name.endsWith('.json'))
      .sort()

    hotelsCache = files.flatMap(
      (name) => JSON.parse(readFileSync(join(cityDir, name), 'utf-8')) as HotelDetail[],
    )
  }

  return hotelsCache
}

/**
 * 單一縣市的旅宿。實作是對 readAllHotels() 的結果做 city 篩選，不會另外開啟
 * 單一縣市的檔案，所以零參與的縣市（目前是雲林縣）不存在對應檔案也不會拋錯，
 * 篩選結果自然是空陣列。
 */
export function readCityHotels(city: string): HotelDetail[] {
  return readAllHotels().filter((hotel) => hotel.city === city)
}

export function readIndex(): IndexEntry[] {
  if (indexCache === null) {
    indexCache = JSON.parse(readFileSync(join(DATA_DIR, 'index.json'), 'utf-8')) as IndexEntry[]
  }

  return indexCache
}
