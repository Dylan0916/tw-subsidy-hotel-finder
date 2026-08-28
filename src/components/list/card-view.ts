import { FILTERABLE_FACILITIES } from '@/lib/filters/facilities'
import { hasRealPromo } from '@/lib/promo/tags'
import type { HotelDetail, Kind, PromoTag } from '@/lib/types'

/**
 * 卡片顯示邏輯的單一來源。
 *
 * 縣市頁的卡片是伺服器端渲染的 .astro 元件，首頁與地圖的卡片是島嶼在瀏覽器端
 * 蓋的 DOM。.astro 元件沒辦法在瀏覽器端呼叫，所以卡片的 HTML 結構必然有兩套。
 * 把「要顯示什麼」收在這裡，重複的就只剩結構，顯示邏輯只有一份而且可以測。
 *
 * 輸入型別刻意窄，讓 IndexEntry 與 HotelDetail 都餵得進去。
 */

export type CardSource = {
  id: string
  name: string
  city: string
  town: string
  kind: Kind
  priceLow: number | null
  totalRooms: number | null
  /** 第一張照片的網址，沒有照片時是 null */
  thumbnail: string | null
  promoTags: readonly PromoTag[]
  /** 是否有真實的加碼優惠。HotelDetail 要用 hasRealPromo(promoRaw) 求得。 */
  hasPromo: boolean
  /** 可篩選的設施子集 */
  fac: readonly string[]
}

export type CardView = {
  id: string
  name: string
  href: string
  thumbnail: string | null
  /** 沒有縮圖時顯示的替代圖示字元 */
  fallbackIcon: string
  /** 業別加地點加房間數合成的一行 */
  meta: string
  /** 優惠標示。沒有優惠時是 null */
  promoLabel: string | null
  /** 設施標籤，最多 MAX_FACILITY_TAGS 個 */
  facilityTags: readonly string[]
  /** 房價那一行 */
  priceLabel: string
  /** 到官網查證連結的無障礙名稱 */
  officialLinkLabel: string
}

/**
 * 一張卡片最多顯示幾個設施標籤。設施最多 9 種，全放會讓設施多的旅宿在清單裡
 * 佔掉好幾行，視覺權重與資訊量不成比例。完整設施在詳細頁。
 */
const MAX_FACILITY_TAGS = 4

function kindLabel(kind: Kind): string {
  return kind === 'hotel' ? '旅館' : '民宿'
}

function fallbackIconFor(kind: Kind): string {
  return kind === 'hotel' ? '🏨' : '🏠'
}

function buildMeta(source: CardSource): string {
  const parts = [kindLabel(source.kind), `${source.city}${source.town}`]

  if (source.totalRooms !== null) {
    parts.push(`${source.totalRooms.toLocaleString('zh-TW')} 間房`)
  }

  return parts.join(' · ')
}

/**
 * 0 與 null 都當成未公告。理由與 lib/subsidy/rate.ts 相同：實測 4 家 priceLow
 * 是 null、另 4 家是 0，把 0 顯示成「0 元起」會讓使用者以為那是免費。
 */
function buildPriceLabel(priceLow: number | null): string {
  if (priceLow === null || priceLow <= 0) {
    return '房價未公告'
  }

  return `${priceLow.toLocaleString('zh-TW')} 元起`
}

/**
 * 「有加碼優惠」不是第 12 個 PromoTag，是從 hasPromo 與空標籤推導出來的。
 * PromoTag 是描述「解析器實際抽出了什麼優惠內容」的封閉聯集；加入一個語意為
 * 「解析器什麼都沒抽到」的成員，會讓這個型別同時描述內容與解析失敗。
 */
function buildPromoLabel(source: CardSource): string | null {
  if (source.promoTags.length > 0) {
    return source.promoTags.join('、')
  }

  if (source.hasPromo) {
    return '有加碼優惠'
  }

  return null
}

/**
 * 到官網查證連結的無障礙名稱。開頭必須逐字保留可見文字「到官網查證」，
 * 否則語音操控使用者說出可見文字時配不到這個連結（WCAG 2.5.3 label in name）。
 * 帶入旅宿名稱是為了讓輔助技術使用者能在同一頁大量相同連結裡分辨每一個指向
 * 哪一家（WCAG 2.4.4 link purpose）。
 */
function buildOfficialLinkLabel(name: string): string {
  return `到官網查證「${name}」是否參與活動`
}

export function toCardView(source: CardSource): CardView {
  return {
    id: source.id,
    name: source.name,
    href: `/hotel/${source.id}`,
    thumbnail: source.thumbnail,
    fallbackIcon: fallbackIconFor(source.kind),
    meta: buildMeta(source),
    promoLabel: buildPromoLabel(source),
    facilityTags: source.fac.slice(0, MAX_FACILITY_TAGS),
    priceLabel: buildPriceLabel(source.priceLow),
    officialLinkLabel: buildOfficialLinkLabel(source.name),
  }
}

/**
 * HotelDetail 轉成 CardSource。
 *
 * 縣市頁的伺服器端卡片拿到的是 HotelDetail，它有完整照片陣列與優惠原文，
 * 需要三處轉換：thumbnail 取第一張照片、hasPromo 用 hasRealPromo 判斷原文、
 * fac 篩成可篩選的設施子集。IndexEntry 不需要轉接，它的欄位已經就是
 * CardSource 的形狀。
 *
 * **fac 的篩法必須與 scripts/output/build.ts 的 toIndexEntry 逐字一致**，
 * 包含用 FILTERABLE_FACILITIES 的順序而不是 hotel.facilities 的順序。
 * HotelDetail.facilities 是完整的 44 種，直接傳進來的話縣市頁的卡片會顯示
 * 「無線網路」這種不可篩選的設施，而島嶼的卡片顯示的是可篩選子集，同一家
 * 旅宿在兩個頁面看起來會不一樣。
 */
export function hotelToCardSource(hotel: HotelDetail): CardSource {
  return {
    id: hotel.id,
    name: hotel.name,
    city: hotel.city,
    town: hotel.town,
    kind: hotel.kind,
    priceLow: hotel.priceLow,
    totalRooms: hotel.totalRooms,
    thumbnail: hotel.images[0] ?? null,
    promoTags: hotel.promoTags,
    hasPromo: hasRealPromo(hotel.promoRaw),
    fac: FILTERABLE_FACILITIES.filter((facility) => hotel.facilities.includes(facility)),
  }
}
