import { notFound } from 'next/navigation'
import { HotelDetail } from './HotelDetail'
import { readAllHotels } from '@/lib/data/build-time'
import { getHotelById } from '@/lib/data/hotel-index'

export function generateStaticParams(): Array<{ id: string }> {
  return readAllHotels().map((hotel) => ({ id: hotel.id }))
}

export default async function HotelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const hotel = getHotelById(id)

  if (hotel === undefined) {
    notFound()
  }

  return <HotelDetail hotel={hotel} />
}
