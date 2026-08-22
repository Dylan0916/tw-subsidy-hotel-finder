import { notFound } from 'next/navigation'
import { readAllHotels } from '@/lib/data/build-time'

export function generateStaticParams(): Array<{ id: string }> {
  return readAllHotels().map((hotel) => ({ id: hotel.id }))
}

export default async function HotelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const hotel = readAllHotels().find((candidate) => candidate.id === id)

  if (hotel === undefined) {
    notFound()
  }

  return (
    <main>
      <h1>{hotel.name}</h1>
      <p>
        {hotel.kind === 'hotel' ? '旅館' : '民宿'} · {hotel.city}
        {hotel.town}
      </p>
      <p>{hotel.address}</p>
      <ul>
        {hotel.tel.map((number) => (
          <li key={number}>{number}</li>
        ))}
      </ul>
      <ul>
        {hotel.facilities.map((facility) => (
          <li key={facility}>{facility}</li>
        ))}
      </ul>
      {hotel.promoRaw.trim() !== '' ? <pre>{hotel.promoRaw}</pre> : null}
    </main>
  )
}
