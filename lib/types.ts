/** 業別。以官方活動名單的 CKIND 為準，不使用 open data 的 HotelClasses。 */
export type Kind = 'hotel' | 'bnb'

/** 官網列表單一列解析結果。此層還不知道自己屬於哪個縣市鄉鎮。 */
export type ScrapedRow = {
  name: string
  /** 官網原始地址，殘缺（無縣市鄉鎮），保留供查證 */
  addressFromOfficial: string
  tel: string[]
  /** 官網加碼優惠原文，已把 br 轉為換行、已解 HTML entity */
  promoRaw: string
}

/** 加上查詢條件後的爬取結果 */
export type ScrapedHotel = ScrapedRow & {
  city: string
  town: string
  kind: Kind
}

/** 從 open data 抽出的精簡欄位 */
export type OpenDataHotel = {
  hotelId: string
  name: string
  city: string
  town: string
  address: string
  lat: number | null
  lng: number | null
  stars: number
  priceLow: number | null
  priceHigh: number | null
  totalRooms: number | null
  facilities: string[]
  images: string[]
  websiteUrl: string | null
  reservationUrls: string[]
  tel: string[]
  parkingSpaces: number
}

export type PromoTag =
  | '官網訂房限定'
  | '電話訂房限定'
  | 'LINE訂房'
  | 'OTA不適用'
  | '第二晚加碼'
  | '免費延退'
  | '業者加碼補助'
  | '贈餐'
  | '會員點數'
  | '贈禮'
  | '體驗活動'

/** 縣市詳細檔的單筆資料 */
export type HotelDetail = {
  id: string
  name: string
  city: string
  town: string
  address: string
  addressFromOfficial: string
  tel: string[]
  kind: Kind
  stars: number
  lat: number | null
  lng: number | null
  priceLow: number | null
  priceHigh: number | null
  totalRooms: number | null
  facilities: string[]
  images: string[]
  websiteUrl: string | null
  reservationUrls: string[]
  promoRaw: string
  promoTags: PromoTag[]
  isOffshore: boolean
  /** 車位數。open data 的 ParkingSpaces，是判斷有無停車位的主要依據。 */
  parkingSpaces: number
  /** join 是否成功。false 代表無經緯度，不上地圖。 */
  matched: boolean
  /**
   * 比對命中的層級：1 = 名稱+縣市+鄉鎮、2 = 名稱+縣市（鄉鎮不同）、
   * 3 = 電話號碼。未命中為 null。層級越高代表比對依據越弱，
   * 弱依據下 open data 的地址（因而地圖座標）與官網回報的鄉鎮可能不一致。
   */
  matchLayer: 1 | 2 | 3 | null
}

/** 首次載入的輕量索引 */
export type IndexEntry = {
  id: string
  name: string
  city: string
  town: string
  kind: Kind
  lat: number | null
  lng: number | null
  stars: number
  priceLow: number | null
  priceHigh: number | null
  hasPromo: boolean
  isOffshore: boolean
  hasParking: boolean
  /**
   * 可篩選的設施子集，不是完整的 44 種。完整清單只有詳細頁需要，
   * 而詳細頁會載入縣市檔。
   *
   * 停車位刻意不放這裡，用 hasParking。實測（2026-08-22）1,046 家只在
   * facilities 寫「停車場」、另有 562 家只有 parkingSpaces > 0，兩邊不重疊，
   * 只讀設施字串會漏掉那 562 家。
   */
  fac: string[]
  /** 加碼優惠標籤，與 HotelDetail.promoTags 相同 */
  promoTags: PromoTag[]
  /** 是否有照片。實測（2026-08-22）1,274 家（29.7%）有，供「只看有照片」篩選。 */
  hasImage: boolean
  /**
   * 房間數。open data 的 TotalRooms，卡片顯示用。
   *
   * 與 hasImage 一樣是顯示用而非篩選用的欄位，但放在索引裡是必要的：
   * 首頁與地圖的卡片來源只有這份索引，不會載入縣市詳細檔。
   */
  totalRooms: number | null
  /**
   * 第一張照片的網址，沒有照片時為 null。卡片縮圖用。
   *
   * hasImage 刻意保留不刪。「只看有照片」的篩選讀 hasImage，那是一個布林
   * 運算；改讀 thumbnail !== null 雖然等價，但會讓篩選邏輯依賴一個顯示用
   * 欄位，兩者的責任會糊在一起。
   */
  thumbnail: string | null
}

/**
 * 名稱切分時容許範圍內的覆蓋率缺漏記錄。因為 data/ 每次執行都會 commit，
 * 這個欄位讓 registry 缺漏的累積趨勢會出現在每日的 git diff 裡，
 * 不需要額外的觀測基礎設施。
 */
export type ToleratedCoverageGap = {
  city: string
  town: string
  kind: Kind
  missing: string[]
}

export type Meta = {
  scrapedAt: string
  openDataUpdateTime: string
  totalHotels: number
  matchedCount: number
  unmatchedCount: number
  cityCounts: Record<string, number>
  /**
   * 每個鄉鎮市區的家數，鍵為 `${city}|${town}`。供健康檢查的鄉鎮層級守門員
   * 比對用，抓縣市層級守門員抓不到的單一鄉鎮無聲清空。
   */
  townCounts: Record<string, number>
  /** 三層比對各命中多少家，供稽核比對強度分布 */
  matchedByLayer: { nameCityTown: number; nameCity: number; phone: number }
  /** 產出本次資料的 git commit hash。git 不可用時為空字串。 */
  pipelineCommit: string
  /** 沒有觸發 CoverageGapError、但仍記錄下來的少量覆蓋率缺漏。沒有缺漏時省略此欄位。 */
  toleratedCoverageGaps?: ToleratedCoverageGap[]
}
