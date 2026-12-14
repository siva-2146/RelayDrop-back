import axios from 'axios';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const nominatimClient = axios.create({
  baseURL: env.nominatimBaseUrl,
  timeout: 8000,
  headers: {
    'User-Agent': env.nominatimUserAgent,
    Accept: 'application/json',
  },
});

const osrmClient = axios.create({
  baseURL: env.osrmBaseUrl,
  timeout: 10000,
});

export function haversineDistanceKm(coordA, coordB) {
  if (
    !coordA ||
    !coordB ||
    typeof coordA.lat !== 'number' ||
    typeof coordA.lng !== 'number' ||
    typeof coordB.lat !== 'number' ||
    typeof coordB.lng !== 'number'
  ) {
    return Infinity;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(coordB.lat - coordA.lat);
  const dLng = toRad(coordB.lng - coordA.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(coordA.lat)) *
      Math.cos(toRad(coordB.lat)) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export async function geocodeAddress(query) {
  if (!query || !query.trim()) {
    throw new ApiError(400, 'Address query is required for geocoding');
  }

  try {
    const res = await nominatimClient.get('/search', {
      params: {
        q: query.trim(),
        format: 'json',
        limit: 5,
        addressdetails: 1,
      },
    });

    const results = (res.data || []).map((item) => ({
      displayName: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
      type: item.type,
    }));

    return {
      provider: 'nominatim',
      results,
    };
  } catch (err) {
    throw new ApiError(
      502,
      `Geocoding provider unavailable (${err.message}). You can select the exact point on the interactive map instead.`
    );
  }
}

export async function reverseGeocode(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    throw new ApiError(400, 'Valid latitude and longitude are required');
  }

  try {
    const res = await nominatimClient.get('/reverse', {
      params: {
        lat,
        lon: lng,
        format: 'json',
      },
    });
    return {
      provider: 'nominatim',
      displayName: res.data?.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lat,
      lng,
    };
  } catch {
    return {
      provider: 'coordinate-fallback',
      displayName: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lat,
      lng,
    };
  }
}

export async function resolveCoordinates(address, existingCoords) {
  if (
    existingCoords &&
    typeof existingCoords.lat === 'number' &&
    typeof existingCoords.lng === 'number' &&
    !Number.isNaN(existingCoords.lat) &&
    !Number.isNaN(existingCoords.lng)
  ) {
    return {
      lat: Number(existingCoords.lat),
      lng: Number(existingCoords.lng),
    };
  }

  const { results } = await geocodeAddress(address);
  if (!results.length) {
    throw new ApiError(
      400,
      `Could not geocode "${address}". Please enter a more specific address or pick the location on the map.`
    );
  }

  return {
    lat: results[0].lat,
    lng: results[0].lng,
  };
}

export async function calculateRoadRoute(waypoints) {
  if (!Array.isArray(waypoints) || waypoints.length < 2) {
    throw new ApiError(400, 'At least two coordinates are required for routing');
  }

  const coordString = waypoints.map((pt) => `${pt.lng},${pt.lat}`).join(';');

  try {
    const res = await osrmClient.get(`/route/v1/driving/${coordString}`, {
      params: {
        overview: 'full',
        geometries: 'geojson',
        steps: false,
      },
    });

    const route = res.data?.routes?.[0];
    if (!route) {
      throw new Error('No route found');
    }

    // Convert GeoJSON [lng, lat] to Leaflet [lat, lng]
    const geometry = (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);

    return {
      provider: 'osrm',
      isFallback: false,
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMinutes: Math.round(route.duration / 60),
      geometry,
    };
  } catch {
    // Fallback straight-line polyline with estimated road factor when OSRM is unreachable
    let totalKm = 0;
    for (let i = 0; i < waypoints.length - 1; i += 1) {
      totalKm += haversineDistanceKm(waypoints[i], waypoints[i + 1]);
    }
    const estimatedRoadKm = Number((totalKm * 1.25).toFixed(2));
    return {
      provider: 'haversine-fallback',
      isFallback: true,
      distanceKm: estimatedRoadKm,
      durationMinutes: Math.max(5, Math.round((estimatedRoadKm / 45) * 60)),
      geometry: waypoints.map((pt) => [pt.lat, pt.lng]),
    };
  }
}

// Minimum distance in km from a point P to a polyline (sampled road route or segment)
export function minDistancePointToRouteKm(point, routePoints) {
  if (!routePoints || routePoints.length === 0) return Infinity;
  if (routePoints.length === 1) {
    return haversineDistanceKm(point, {
      lat: routePoints[0][0],
      lng: routePoints[0][1],
    });
  }

  let minKm = Infinity;
  // Sample dense OSRM polylines cleanly for fast accurate distance
  const step = routePoints.length > 250 ? Math.ceil(routePoints.length / 250) : 1;
  for (let i = 0; i < routePoints.length; i += step) {
    const pt = routePoints[i];
    const d = haversineDistanceKm(point, { lat: pt[0], lng: pt[1] });
    if (d < minKm) minKm = d;
  }
  const last = routePoints[routePoints.length - 1];
  const lastDist = haversineDistanceKm(point, { lat: last[0], lng: last[1] });
  if (lastDist < minKm) minKm = lastDist;
  return Number(minKm.toFixed(2));
}
