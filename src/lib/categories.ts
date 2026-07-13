import type { CategoryConfig, CategoryId } from '../types';

export const CATEGORIES: CategoryConfig[] = [
  {
    id: 'coffee',
    label: 'Coffee',
    letter: 'C',
    color: '#6b4226',
    bgColor: '#f0e6da',
    googleTypes: ['cafe'],
    googleExcludeTypes: ['convenience_store', 'gas_station', 'visitor_center', 'tourist_attraction', 'travel_agency'],
  },
  {
    id: 'dining',
    label: 'Dining',
    letter: 'D',
    color: '#b5451b',
    bgColor: '#fde8e0',
    googleTypes: ['restaurant'],
  },
  {
    id: 'fitness',
    label: 'Fitness',
    letter: 'F',
    color: '#1a5c3a',
    bgColor: '#ddf0e6',
    googleTypes: ['gym'],
  },
  {
    id: 'transit',
    label: 'Transit',
    letter: 'T',
    color: '#1a4080',
    bgColor: '#dde8f8',
    googleTypes: ['subway_station', 'train_station', 'light_rail_station', 'bus_station', 'transit_station'],
  },
  {
    id: 'hotel',
    label: 'Hotels',
    letter: 'H',
    color: '#6b3d8c',
    bgColor: '#eeddf8',
    googleTypes: ['lodging'],
  },
  {
    id: 'park',
    label: 'Parks',
    letter: 'P',
    color: '#2d6b1e',
    bgColor: '#e2f2dd',
    googleTypes: ['park'],
  },
  {
    id: 'retail',
    label: 'Retail',
    letter: 'R',
    color: '#7a5c1e',
    bgColor: '#f5edd8',
    googleTypes: ['store', 'department_store', 'shopping_mall'],
  },
];

export const CATEGORY_MAP = new Map<CategoryId, CategoryConfig>(
  CATEGORIES.map((c) => [c.id, c])
);

export const RADIUS_OPTIONS = [
  { label: '0.5 mi', value: 0.5 },
  { label: '1 mi', value: 1.0 },
  { label: '2 mi', value: 2.0 },
];

export function milesToMeters(miles: number): number {
  return miles * 1609.344;
}

export function metersToMiles(meters: number): number {
  return meters / 1609.344;
}

export function walkMinutes(miles: number): number {
  return Math.round((miles / 3) * 60);
}

export function haversineDistanceMiles(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
