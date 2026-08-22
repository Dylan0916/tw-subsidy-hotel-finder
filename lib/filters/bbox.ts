import type { IndexEntry } from '../types'

/** 地圖可見範圍。與 Leaflet 的 LatLngBounds 對應。 */
export type Bounds = {
  south: number
  west: number
  north: number
  east: number
}

export type BboxSplit = {
  /** 在地圖可見範圍內的旅宿。bounds 為 null 時是全部有座標的旅宿。 */
  inView: IndexEntry[]
  /**
   * 沒有經緯度的旅宿。實測 4 家，它們在觀光署的旅宿登記檔裡查不到。
   *
   * 這一組刻意與 inView 分開回傳而不是併入或丟棄。它們上不了地圖，
   * 若清單完全由地圖範圍決定就會從整個網站消失，而它們恰好是最可能被
   * 追問「為什麼查不到」的幾家。分開回傳讓呼叫端不可能忘記處理它們。
   */
  withoutCoordinates: IndexEntry[]
}

function isInside(lat: number, lng: number, bounds: Bounds): boolean {
  return lat >= bounds.south && lat <= bounds.north && lng >= bounds.west && lng <= bounds.east
}

export function splitByBounds(entries: readonly IndexEntry[], bounds: Bounds | null): BboxSplit {
  const inView: IndexEntry[] = []
  const withoutCoordinates: IndexEntry[] = []

  for (const entry of entries) {
    if (entry.lat === null || entry.lng === null) {
      withoutCoordinates.push(entry)
      continue
    }

    if (bounds === null || isInside(entry.lat, entry.lng, bounds)) {
      inView.push(entry)
    }
  }

  return { inView, withoutCoordinates }
}
