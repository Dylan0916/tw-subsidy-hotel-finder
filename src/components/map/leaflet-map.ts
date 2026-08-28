import L from 'leaflet'
import 'leaflet.markercluster'
import type { Bounds } from '@/lib/filters/bbox'
import type { MapView } from '@/lib/filters/map-view'
import type { IndexEntry } from '@/lib/types'
import { MAX_TILE_ZOOM, TILE_ATTRIBUTION, TILE_URL } from '@/src/components/map/tile-config'

/**
 * Leaflet 的封裝。這是唯一 import Leaflet 的檔案，其他模組只認識 MapHandle。
 *
 * pin 用 L.circleMarker 而不是 L.marker。實測（2026-08-28）：Leaflet 打包後的
 * JS 裡是裸的 marker-icon.png、marker-icon-2x.png、marker-shadow.png，靠執行期
 * 的 _detectIconPath() 嗅探 CSS 去猜路徑，那條路徑在打包工具下很脆弱。
 * circleMarker 完全不用圖檔，實測 4,284 個在真實 Chrome 裡 0 張破圖。
 */

export type MapHandle = {
  /** 用符合篩選條件的旅宿重畫 pin */
  setPins(entries: readonly IndexEntry[]): void
  /** 目前的地圖範圍，供 splitByBounds 使用 */
  getBounds(): Bounds
  /** 目前的中心點與縮放層級，供網址同步使用 */
  getView(): MapView
  /** 地圖停止移動後呼叫，已 debounce */
  onViewSettled(handler: () => void): void
  /** 點 pin 時呼叫，帶旅宿 id */
  onPinClick(handler: (id: string) => void): void
  /** 讓某個 id 的 pin 進入或離開強調狀態 */
  setHighlighted(id: string | null): void
  /**
   * 通知 Leaflet 重新量測容器尺寸。
   *
   * Leaflet 會快取容器尺寸，容器從隱藏變成顯示或尺寸改變之後不通知它，
   * 地圖會渲染成 0 高度或磁磚錯位。手機版的地圖藏在覆蓋層裡，打開時
   * 必須呼叫這個。
   */
  refreshSize(): void
}

const PIN_RADIUS = 6
const PIN_STYLE: L.CircleMarkerOptions = {
  radius: PIN_RADIUS,
  weight: 1,
  color: '#1d4ed8',
  fillColor: '#3b82f6',
  fillOpacity: 0.8,
}
const PIN_STYLE_HIGHLIGHTED: L.CircleMarkerOptions = {
  radius: PIN_RADIUS + 3,
  weight: 2,
  color: '#b91c1c',
  fillColor: '#ef4444',
  fillOpacity: 1,
}

/**
 * 地圖停止移動後才重算清單的延遲。上游 spec §6 要求 debounce，不是每一格都重算。
 * moveend 與 zoomend 本身已經是「停止後」的事件，但連續操作會連發，
 * 這個延遲把一串連發收斂成一次。
 */
const VIEW_SETTLED_DELAY_MS = 150

function toBounds(latLngBounds: L.LatLngBounds): Bounds {
  return {
    south: latLngBounds.getSouth(),
    west: latLngBounds.getWest(),
    north: latLngBounds.getNorth(),
    east: latLngBounds.getEast(),
  }
}

export function createMap(container: HTMLElement, view: MapView): MapHandle {
  const map = L.map(container, { maxZoom: MAX_TILE_ZOOM }).setView(
    [view.center.lat, view.center.lng],
    view.zoom,
  )

  L.tileLayer(TILE_URL, {
    attribution: TILE_ATTRIBUTION,
    maxZoom: MAX_TILE_ZOOM,
  }).addTo(map)

  const cluster = L.markerClusterGroup()
  map.addLayer(cluster)

  const pinsById = new Map<string, L.CircleMarker>()
  let highlightedId: string | null = null
  let pinClickHandler: ((id: string) => void) | null = null

  function setPins(entries: readonly IndexEntry[]): void {
    cluster.clearLayers()
    pinsById.clear()
    highlightedId = null

    const layers: L.CircleMarker[] = []

    for (const entry of entries) {
      if (entry.lat === null || entry.lng === null) {
        continue
      }

      const pin = L.circleMarker([entry.lat, entry.lng], PIN_STYLE)

      pin.on('click', () => {
        pinClickHandler?.(entry.id)
      })

      pinsById.set(entry.id, pin)
      layers.push(pin)
    }

    // 批次 API，不要在迴圈裡一個一個 addLayer。實測 4,284 個只花 32 到 36 毫秒。
    cluster.addLayers(layers)
  }

  return {
    setPins,

    getBounds(): Bounds {
      return toBounds(map.getBounds())
    },

    getView(): MapView {
      const center = map.getCenter()

      return { center: { lat: center.lat, lng: center.lng }, zoom: map.getZoom() }
    },

    onViewSettled(handler: () => void): void {
      let timer: ReturnType<typeof setTimeout> | null = null

      const schedule = (): void => {
        if (timer !== null) {
          clearTimeout(timer)
        }

        timer = setTimeout(handler, VIEW_SETTLED_DELAY_MS)
      }

      map.on('moveend', schedule)
      map.on('zoomend', schedule)
    },

    onPinClick(handler: (id: string) => void): void {
      pinClickHandler = handler
    },

    setHighlighted(id: string | null): void {
      if (highlightedId !== null) {
        pinsById.get(highlightedId)?.setStyle(PIN_STYLE)
      }

      highlightedId = id

      if (id !== null) {
        const pin = pinsById.get(id)

        if (pin !== undefined) {
          pin.setStyle(PIN_STYLE_HIGHLIGHTED)
          pin.bringToFront()
        }
      }
    },

    refreshSize(): void {
      map.invalidateSize()
    },
  }
}
