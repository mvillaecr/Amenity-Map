export type CategoryId =
  | 'coffee'
  | 'dining'
  | 'fitness'
  | 'transit'
  | 'hotel'
  | 'park'
  | 'retail';

export interface CategoryConfig {
  id: CategoryId;
  label: string;
  letter: string;
  color: string;
  bgColor: string;
  googleTypes: string[];
  googleExcludeTypes?: string[];
}

export interface Amenity {
  id: string;
  name: string;
  category: CategoryId;
  address: string;
  latitude: number;
  longitude: number;
  distanceMiles: number;
  walkMinutes: number;
}

export interface SavedMap {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  active_categories: CategoryId[];
  radius_miles: number;
  created_at: string;
}

export interface MapLocation {
  address: string;
  latitude: number;
  longitude: number;
}
