import type { Amenity } from '../types';
import { CATEGORIES } from './categories';

export interface GeoCluster {
  id: number;
  centroid: { lat: number; lng: number };
  members: Amenity[];
}

const CATEGORY_ORDER = CATEGORIES.map((c) => c.id);

export function kMeansClusters(amenities: Amenity[], k: number): GeoCluster[] {
  if (!amenities.length) return [];
  const actualK = Math.min(k, amenities.length);

  // K-means++ seeding
  const shuffled = amenities.slice().sort(() => Math.random() - 0.5);
  const seeds: { lat: number; lng: number }[] = [
    { lat: shuffled[0].latitude, lng: shuffled[0].longitude },
  ];
  for (let s = 1; s < actualK; s++) {
    const dists = amenities.map((a) => {
      let minD = Infinity;
      for (const seed of seeds) {
        const d = (a.latitude - seed.lat) ** 2 + (a.longitude - seed.lng) ** 2;
        if (d < minD) minD = d;
      }
      return minD;
    });
    const total = dists.reduce((acc, d) => acc + d, 0);
    let r = Math.random() * total;
    let chosen = amenities[0];
    for (let i = 0; i < amenities.length; i++) {
      r -= dists[i];
      if (r <= 0) { chosen = amenities[i]; break; }
    }
    seeds.push({ lat: chosen.latitude, lng: chosen.longitude });
  }

  let centroids = [...seeds];
  let assignments = new Array(amenities.length).fill(0);

  for (let iter = 0; iter < 25; iter++) {
    assignments = amenities.map((a) => {
      let minD = Infinity, best = 0;
      centroids.forEach((c, i) => {
        const d = (a.latitude - c.lat) ** 2 + (a.longitude - c.lng) ** 2;
        if (d < minD) { minD = d; best = i; }
      });
      return best;
    });
    centroids = centroids.map((c, i) => {
      const m = amenities.filter((_, j) => assignments[j] === i);
      if (!m.length) return c;
      return {
        lat: m.reduce((s, a) => s + a.latitude, 0) / m.length,
        lng: m.reduce((s, a) => s + a.longitude, 0) / m.length,
      };
    });
  }

  return centroids
    .map((centroid, i) => ({
      id: i,
      centroid,
      members: amenities
        .filter((_, j) => assignments[j] === i)
        .sort((a, b) => {
          const cd = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
          return cd !== 0 ? cd : a.distanceMiles - b.distanceMiles;
        }),
    }))
    .filter((c) => c.members.length > 0);
}
