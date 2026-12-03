import type { LocationInfo } from '../types/ibadah'

export function getCurrentCoordinates(): Promise<{
  latitude: number
  longitude: number
  accuracy?: number
}> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation tidak didukung di browser ini'))
      return
    }

    let best: GeolocationPosition | null = null
    let settled = false

    const finish = () => {
      if (settled) return
      settled = true
      navigator.geolocation.clearWatch(watchId)
      window.clearTimeout(timer)
      if (best) {
        resolve({
          latitude: best.coords.latitude,
          longitude: best.coords.longitude,
          accuracy: Math.round(best.coords.accuracy),
        })
      }
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!best || pos.coords.accuracy < best.coords.accuracy) {
          best = pos
        }
        // Lock immediately once GPS accuracy is <= 15 meters
        if (pos.coords.accuracy <= 15) {
          finish()
        }
      },
      (err) => {
        if (best) {
          finish()
          return
        }
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          navigator.geolocation.clearWatch(watchId)
          reject(new Error(err.message || 'Izin lokasi ditolak'))
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    )

    // Give GPS up to 8s to refine accuracy before returning best reading
    const timer = window.setTimeout(() => {
      if (best) {
        finish()
      } else if (!settled) {
        settled = true
        navigator.geolocation.clearWatch(watchId)
        reject(new Error('Waktu tunggu GPS habis, coba lagi di area terbuka'))
      }
    }, 8000)
  })
}

/**
 * Reverse geocodes coordinates using OpenStreetMap Nominatim.
 * Falls back gracefully to formatted coordinates when offline or rate-limited.
 */
export async function reverseGeocode(
  latitude: number,
  longitude: number
): Promise<LocationInfo> {
  const fallback: LocationInfo = {
    latitude,
    longitude,
    regionTitle: 'Lokasi Terdeteksi, Indonesia',
    fullAddress: `Lat ${latitude.toFixed(6)}, Long ${longitude.toFixed(6)}`,
    countryCode: 'ID',
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&zoom=18&addressdetails=1&accept-language=id`

    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
      },
    })

    if (!response.ok) return fallback
    const data = await response.json()
    const addr = data.address ?? {}

    const cityOrRegency =
      addr.city ||
      addr.county ||
      addr.regency ||
      addr.municipality ||
      addr.town ||
      addr.village ||
      'Indonesia'
    const state = addr.state || addr.region || ''
    const country = addr.country || 'Indonesia'

    const regionParts = [cityOrRegency, state, country].filter(Boolean)
    const regionTitle = regionParts.join(', ')

    const streetParts = [
      addr.road || addr.pedestrian || addr.residential,
      addr.village || addr.suburb || addr.neighbourhood,
      addr.city_district || addr.district,
      cityOrRegency,
      state,
      addr.postcode,
      country,
    ].filter(Boolean)

    return {
      latitude,
      longitude,
      regionTitle,
      fullAddress:
        streetParts.length > 0
          ? streetParts.join(', ')
          : data.display_name || fallback.fullAddress,
      countryCode: (addr.country_code || 'id').toUpperCase(),
    }
  } catch {
    return fallback
  }
}

/**
 * Converts lat/lng to Web Mercator slippy tile coordinates for mini satellite map rendering.
 */
export function latLngToTile(lat: number, lng: number, zoom: number) {
  const latRad = (lat * Math.PI) / 180
  const n = 2 ** zoom
  const xFloat = ((lng + 180) / 360) * n
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n

  return {
    x: Math.floor(xFloat),
    y: Math.floor(yFloat),
    offsetX: xFloat - Math.floor(xFloat),
    offsetY: yFloat - Math.floor(yFloat),
    zoom,
  }
}
