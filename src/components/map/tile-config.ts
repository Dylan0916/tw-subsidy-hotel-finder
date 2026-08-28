import type { MapView } from '@/lib/filters/map-view'

/**
 * 圖磚設定的單一來源。
 *
 * 上游 spec §6 要求集中在一個模組：OSM 有 Tile Usage Policy，流量成長後要能
 * 換到 MapTiler 或 Stadia 而不必動其他程式碼。
 */

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

/**
 * OpenStreetMap 的 attribution。
 *
 * **這是法律標示，不可省。** 上游 spec §17 與 §6 都明確要求，OSM 的授權條款
 * 也要求標示來源。移除它不只是設計選擇，是授權違規。
 */
export const TILE_ATTRIBUTION =
  '地圖資料 &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> 貢獻者'

/** OSM 的圖磚實際只到 19 級，超過會回 404 */
export const MAX_TILE_ZOOM = 19

/** 預設視野：整個台灣本島加離島大致都看得到 */
export const DEFAULT_VIEW: MapView = {
  center: { lat: 23.7, lng: 120.9 },
  zoom: 7,
}
