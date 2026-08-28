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
  /**
   * 依當下主題重畫所有一般 pin 的顏色。強調中的 pin 不受影響，它的顏色
   * 不隨主題變化。
   *
   * Leaflet 收字串色值不吃 CSS 變數，所以切換深色模式時 CSS 那一套不會
   * 影響已經畫好的 pin，必須主動重設。
   */
  refreshPinStyle(): void
}

const PIN_RADIUS = 6

/**
 * 一般 pin 的顏色。
 *
 * Leaflet 的 CircleMarkerOptions 收字串色值，不吃 CSS 變數，所以不能寫
 * var(--pin-fill)。兩組色值與 tokens.css 的 --pin-fill／--pin-stroke
 * 及其 --dark-* 對應項保持一致，改色時兩邊都要改。
 *
 * 淺色用 teal-600 填、teal-800 描邊；深色用 teal-500 填、teal-300 描邊。
 * 深色底上需要更亮才看得清楚。
 *
 * 強調中的 pin（PIN_STYLE_HIGHLIGHTED）刻意不跟著主題變色，維持既有的紅色。
 * 它的作用是跟一般 pin 有強烈的顏色反差好讓使用者一眼找到，套用主色的
 * 藍綠色反而會讓強調色跟一般色系太接近、辨識度變差。這是既有設計，本次
 * 只換一般 pin 的顏色，不改強調色的語意。
 */
const PIN_COLORS = {
  light: { stroke: 'oklch(43.7% 0.078 188.216)', fill: 'oklch(60% 0.118 184.704)' },
  dark: { stroke: 'oklch(85.5% 0.138 181.071)', fill: 'oklch(70.4% 0.14 182.503)' },
} as const

type ThemeName = keyof typeof PIN_COLORS

function pinStyle(theme: ThemeName): L.CircleMarkerOptions {
  return {
    radius: PIN_RADIUS,
    weight: 1,
    color: PIN_COLORS[theme].stroke,
    fillColor: PIN_COLORS[theme].fill,
    fillOpacity: 0.8,
  }
}

/** 強調中的 pin。顏色維持既有的紅色，不隨主題改變，理由見上方常數的註解。 */
const PIN_STYLE_HIGHLIGHTED: L.CircleMarkerOptions = {
  radius: PIN_RADIUS + 3,
  weight: 2,
  color: '#b91c1c',
  fillColor: '#ef4444',
  fillOpacity: 1,
}

/** 畫面目前實際是深色還是淺色。判斷方式與 BaseLayout 的 inline script 一致。 */
function currentTheme(): ThemeName {
  const explicit = document.documentElement.dataset.theme

  if (explicit === 'dark' || explicit === 'light') {
    return explicit
  }

  return typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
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
  let theme = currentTheme()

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

      const pin = L.circleMarker([entry.lat, entry.lng], pinStyle(theme))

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
        pinsById.get(highlightedId)?.setStyle(pinStyle(theme))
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

    refreshPinStyle(): void {
      theme = currentTheme()

      // 逐一重設既有 pin 的樣式，不整批重畫。重畫要把 4,284 個 pin
      // 全部移除再重建，實測建立一次是 32 到 36 毫秒，切換主題不值得付
      // 那個成本。強調中的那個維持紅色不變，只換其餘的一般樣式，這樣
      // 目前正在強調的 pin 不會被這次呼叫誤還原成一般樣式。
      for (const [id, pin] of pinsById) {
        if (id !== highlightedId) {
          pin.setStyle(pinStyle(theme))
        }
      }
    },
  }
}
