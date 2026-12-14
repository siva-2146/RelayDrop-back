import { env } from '../config/env.js';
import { haversineDistanceKm, minDistancePointToRouteKm } from './geoService.js';

const SIZE_RANK = { Small: 1, Medium: 2, Large: 3 };

function parseDateTime(dateValue, timeString = '09:00') {
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return null;
  const [hh, mm] = String(timeString || '09:00')
    .split(':')
    .map((n) => Number(n));
  const combined = new Date(d);
  combined.setHours(Number.isFinite(hh) ? hh : 9, Number.isFinite(mm) ? mm : 0, 0, 0);
  return combined;
}

function interpolateSegment(start, end, steps = 20) {
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    pts.push([
      start.lat + (end.lat - start.lat) * t,
      start.lng + (end.lng - start.lng) * t,
    ]);
  }
  return pts;
}

export function scoreMatch(request, journey, options = {}) {
  const maxPickupKm = Number(options.maxPickupKm ?? env.matchMaxPickupKm);
  const maxRouteDeviationKm = Number(options.maxRouteDeviationKm ?? env.matchMaxRouteDeviationKm);

  // 1. Capacity & Size Compatibility (Hard Constraints)
  if ((journey.availableCapacity ?? 0) < (request.parcelWeight ?? 0)) {
    return null;
  }
  const reqSizeRank = SIZE_RANK[request.parcelSize] || 1;
  const maxSizeRank = SIZE_RANK[journey.maxParcelSize] || 2;
  if (reqSizeRank > maxSizeRank) {
    return null;
  }

  // 2. Pickup Proximity (Sender pickup vs Traveller starting point OR early route)
  const pickupFromStartKm = haversineDistanceKm(
    request.pickupCoordinates,
    journey.startingCoordinates
  );

  const routePoints =
    Array.isArray(journey.routeGeometry) && journey.routeGeometry.length >= 2
      ? journey.routeGeometry
      : interpolateSegment(journey.startingCoordinates, journey.destinationCoordinates);

  const pickupToRouteKm = minDistancePointToRouteKm(request.pickupCoordinates, routePoints);
  const effectivePickupKm = Math.min(pickupFromStartKm, pickupToRouteKm);

  if (effectivePickupKm > maxPickupKm) {
    return null;
  }

  // 3. Destination Proximity to Traveller Route
  const destinationToRouteKm = minDistancePointToRouteKm(
    request.deliveryCoordinates,
    routePoints
  );
  const destinationFromEndKm = haversineDistanceKm(
    request.deliveryCoordinates,
    journey.destinationCoordinates
  );
  const effectiveDestinationKm = Math.min(destinationToRouteKm, destinationFromEndKm);

  if (effectiveDestinationKm > maxRouteDeviationKm) {
    return null;
  }

  // 4. Travel Date & Departure Time Compatibility
  const journeyDeparture = parseDateTime(journey.travelDate, journey.departureTime);
  const preferredDate = new Date(request.preferredDate);
  const deadlineDate = new Date(request.deliveryDeadline);

  if (!journeyDeparture) return null;
  // Journey must depart before or on delivery deadline (+12h grace)
  if (journeyDeparture.getTime() > deadlineDate.getTime() + 12 * 3600 * 1000) {
    return null;
  }

  const timeDiffHours = Math.abs(journeyDeparture.getTime() - preferredDate.getTime()) / 3600000;

  // Component scores (0..100)
  const pickupScore = Math.max(0, 100 - (effectivePickupKm / maxPickupKm) * 100);
  const routeScore = Math.max(0, 100 - (effectiveDestinationKm / maxRouteDeviationKm) * 100);
  const timeScore = Math.max(0, 100 - Math.min(timeDiffHours, 72) * (100 / 72));
  const capacityRatio =
    journey.availableCapacity > 0
      ? Math.min(1, (journey.availableCapacity - request.parcelWeight) / journey.availableCapacity + 0.3)
      : 0;
  const capacityScore = Math.round(capacityRatio * 100);

  const totalScore = Math.round(
    pickupScore * 0.35 + routeScore * 0.35 + timeScore * 0.2 + capacityScore * 0.1
  );

  const explanation = [
    `Pickup is ${effectivePickupKm} km from traveller start/route (limit ${maxPickupKm} km).`,
    `Drop-off is ${effectiveDestinationKm} km from traveller route corridor (limit ${maxRouteDeviationKm} km).`,
    `Departs ${journey.departureTime} (${Math.round(timeDiffHours)}h from preferred date, within deadline).`,
    `${journey.availableCapacity} kg spare capacity fits ${request.parcelWeight} kg ${request.parcelSize} parcel.`,
  ];

  return {
    matchScore: Math.min(99, Math.max(1, totalScore)),
    breakdown: {
      pickupScore: Math.round(pickupScore),
      routeScore: Math.round(routeScore),
      timeScore: Math.round(timeScore),
      capacityScore: Math.round(capacityScore),
    },
    metrics: {
      pickupFromStartKm,
      effectivePickupKm,
      destinationToRouteKm: effectiveDestinationKm,
      timeDiffHours: Number(timeDiffHours.toFixed(1)),
      remainingCapacityAfterKg: Number(
        (journey.availableCapacity - request.parcelWeight).toFixed(2)
      ),
    },
    explanation,
  };
}
