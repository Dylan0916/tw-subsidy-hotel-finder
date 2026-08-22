import type { OpenDataHotel } from '../../lib/types'

type RawAddress = {
  City?: string
  Town?: string
  StreetAddress?: string
}

type RawHotel = {
  HotelID?: string
  HotelName?: string
  PositionLat?: number | null
  PositionLon?: number | null
  HotelStars?: number
  PostalAddress?: RawAddress | null
  Telephones?: Array<{ Tel?: string }> | null
  Images?: Array<{ URL?: string }> | null
  ServiceInfo?: string | null
  ParkingSpaces?: number | null
  WebsiteURL?: string | null
  ReservationURLs?: Array<{ URL?: string }> | string[] | null
  TotalRooms?: number | null
  LowestPrice?: number | null
  CeilingPrice?: number | null
}

function toNullableString(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim()

  return trimmed === '' ? null : trimmed
}

function toNullableNumber(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function toReservationUrls(value: RawHotel['ReservationURLs']): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((entry) => (typeof entry === 'string' ? entry : entry.URL ?? ''))
    .map((url) => url.trim())
    .filter((url) => url !== '')
}

/** ServiceInfo 是逗號分隔字串，且常含空欄位，例如「無線網路,,,,,自行車友善旅宿」 */
function toFacilities(serviceInfo: string | null | undefined): string[] {
  return (serviceInfo ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
}

function toHotel(raw: RawHotel): OpenDataHotel {
  const address = raw.PostalAddress ?? {}
  const city = (address.City ?? '').trim()
  const town = (address.Town ?? '').trim()
  const street = (address.StreetAddress ?? '').trim()

  return {
    hotelId: (raw.HotelID ?? '').trim(),
    name: (raw.HotelName ?? '').trim(),
    city,
    town,
    address: `${city}${town}${street}`,
    lat: toNullableNumber(raw.PositionLat),
    lng: toNullableNumber(raw.PositionLon),
    stars: raw.HotelStars ?? 0,
    priceLow: toNullableNumber(raw.LowestPrice),
    priceHigh: toNullableNumber(raw.CeilingPrice),
    totalRooms: toNullableNumber(raw.TotalRooms),
    facilities: toFacilities(raw.ServiceInfo),
    images: (raw.Images ?? [])
      .map((image) => (image.URL ?? '').trim())
      .filter((url) => url !== ''),
    websiteUrl: toNullableString(raw.WebsiteURL),
    reservationUrls: toReservationUrls(raw.ReservationURLs),
    tel: (raw.Telephones ?? [])
      .map((phone) => (phone.Tel ?? '').trim())
      .filter((tel) => tel !== ''),
    parkingSpaces: raw.ParkingSpaces ?? 0,
  }
}

export function normalizeOpenData(raw: unknown): { updateTime: string; hotels: OpenDataHotel[] } {
  const payload = raw as { UpdateTime?: string; Hotels?: RawHotel[] }

  if (!Array.isArray(payload.Hotels)) {
    throw new Error('open data payload 缺少 Hotels 陣列，格式可能已變更')
  }

  return {
    updateTime: payload.UpdateTime ?? '',
    hotels: payload.Hotels.map(toHotel),
  }
}
