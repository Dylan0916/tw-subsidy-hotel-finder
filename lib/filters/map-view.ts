/**
 * 地圖視野與 URL query string 的雙向轉換。
 *
 * 存中心點加縮放層級，不存地圖範圍。範圍會跟著螢幕寬度變：在寬螢幕分享一個
 * 帶範圍的網址，用手機打開時 Leaflet 沒辦法重現同一個範圍，只能挑一個湊得上
 * 的縮放，結果兩人看到的畫面不一樣。中心點加縮放是 3 個數字而不是 4 個，能
 * 精確重現，也正好對上 Leaflet 的 map.setView([lat, lng], zoom)。
 *
 * splitByBounds 需要的 Bounds 屬於衍生值，執行時從 map.getBounds() 取得，
 * 不存進網址。
 */

export type MapView = {
  center: { lat: number; lng: number }
  zoom: number
}

/**
 * 經緯度保留的小數位數。5 位約等於 1 公尺，再細只是雜訊，還會讓網址變醜。
 */
const COORDINATE_DECIMALS = 5

/**
 * 允許的縮放層級範圍。Leaflet 的圖磚圖層最大到 22，OSM 實際只到 19，
 * 這裡取寬鬆的上界，目的是擋掉手動改壞的網址而不是限制設計。
 */
const MIN_ZOOM = 0
const MAX_ZOOM = 22

const MIN_LATITUDE = -90
const MAX_LATITUDE = 90
const MIN_LONGITUDE = -180
const MAX_LONGITUDE = 180

/**
 * 四捨五入到指定小數位並去掉尾隨的零。
 * Number() 會把 '25.10000' 變成 25.1，字串化後就沒有尾隨零。
 */
function formatCoordinate(value: number): string {
  return `${Number(value.toFixed(COORDINATE_DECIMALS))}`
}

export function mapViewToSearchParams(view: MapView): URLSearchParams {
  const params = new URLSearchParams()

  params.set('lat', formatCoordinate(view.center.lat))
  params.set('lng', formatCoordinate(view.center.lng))
  params.set('z', `${view.zoom}`)

  return params
}

/** 有限的數字才通過。空字串、null、非數字一律回傳 null。 */
function parseFiniteNumber(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return null
  }

  const value = Number(raw)

  return Number.isFinite(value) ? value : null
}

function isWithin(value: number, min: number, max: number): boolean {
  return value >= min && value <= max
}

/**
 * 從 query string 取出地圖視野。
 *
 * 任一參數缺少、不是數字、或超出合理範圍時回傳 null，呼叫端改用預設視野。
 * 不合法的值一律回傳 null 而非拋錯：query string 來自使用者可編輯的網址，
 * 一個手動改壞的參數不該讓整個頁面爛掉。這與 lib/filters/url.ts 的既有
 * 立場一致。
 *
 * 縮放層級只接受整數。不啟用 Leaflet 的分數縮放，避免網址出現 z=7.3241
 * 這種值，也避免往返時的浮點誤差。
 */
export function searchParamsToMapView(params: URLSearchParams): MapView | null {
  const lat = parseFiniteNumber(params.get('lat'))
  const lng = parseFiniteNumber(params.get('lng'))
  const zoom = parseFiniteNumber(params.get('z'))

  if (lat === null || lng === null || zoom === null) {
    return null
  }

  if (!isWithin(lat, MIN_LATITUDE, MAX_LATITUDE)) {
    return null
  }

  if (!isWithin(lng, MIN_LONGITUDE, MAX_LONGITUDE)) {
    return null
  }

  if (!Number.isInteger(zoom) || !isWithin(zoom, MIN_ZOOM, MAX_ZOOM)) {
    return null
  }

  return { center: { lat, lng }, zoom }
}
