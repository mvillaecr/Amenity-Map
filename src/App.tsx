import { useState, useCallback, useRef, useEffect } from 'react';
import { Bookmark, BookOpen, AlertCircle, X, Pin, Layers } from 'lucide-react';
import MapView, { type MapViewStyle } from './components/MapView';
import AddressSearch from './components/AddressSearch';
import CategoryFilter from './components/CategoryFilter';
import AmenitySidebar from './components/AmenitySidebar';
import SavedMapsDrawer from './components/SavedMapsDrawer';
import { supabase } from './lib/supabase';
import { CATEGORY_MAP, walkMinutes, haversineDistanceMiles, milesToMeters } from './lib/categories';
import { kMeansClusters, type GeoCluster } from './lib/clusters';
import type { Amenity, CategoryId, MapLocation, SavedMap } from './types';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string;
const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_PLACES_KEY as string;
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const PLACES_ENDPOINT = `${SUPABASE_URL}/functions/v1/places-search`;

const DEFAULT_CATEGORIES: CategoryId[] = ['coffee', 'dining', 'fitness'];

interface GooglePlace {
  id: string;
  displayName: { text: string };
  formattedAddress?: string;
  location: { latitude: number; longitude: number };
}

async function fetchGooglePlaces(
  catId: CategoryId,
  lat: number,
  lng: number,
  radiusMeters: number,
  signal: AbortSignal
): Promise<Amenity[]> {
  const cat = CATEGORY_MAP.get(catId);
  if (!cat) return [];

  const params = new URLSearchParams({
    ll: `${lat},${lng}`,
    radius: String(Math.round(radiusMeters)),
    types: cat.googleTypes.join(','),
  });
  if (cat.googleExcludeTypes?.length) {
    params.set('excludedTypes', cat.googleExcludeTypes.join(','));
  }

  const res = await fetch(`${PLACES_ENDPOINT}?${params}`, {
    headers: { 'X-Goog-Key': GOOGLE_KEY },
    signal,
  });

  const data = await res.json();
  if (!res.ok) {
    console.error(`[places-search] HTTP ${res.status}`, data);
    throw new Error(`places-search ${res.status}: ${JSON.stringify(data)}`);
  }

  const places: GooglePlace[] = (data as { places?: GooglePlace[] }).places ?? [];

  return places
    .filter((p) => p.location)
    .map((p) => {
      const distMiles = haversineDistanceMiles(lat, lng, p.location.latitude, p.location.longitude);
      return {
        id: p.id,
        name: p.displayName?.text ?? 'Unknown',
        category: catId,
        address: p.formattedAddress ?? '',
        latitude: p.location.latitude,
        longitude: p.location.longitude,
        distanceMiles: distMiles,
        walkMinutes: walkMinutes(distMiles),
      };
    });
}

export default function App() {
  const [location, setLocation] = useState<MapLocation | null>(null);
  const [activeCategories, setActiveCategories] = useState<CategoryId[]>(DEFAULT_CATEGORIES);
  const [radiusMiles, setRadiusMiles] = useState(0.5);
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'distance' | 'category'>('distance');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [savePromptOpen, setSavePromptOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [mapViewStyle, setMapViewStyle] = useState<MapViewStyle>('pins');
  const [clusters, setClusters] = useState<GeoCluster[]>([]);
  const fetchAbortRef = useRef<AbortController | null>(null);

  // Recompute clusters whenever amenities or view style changes
  useEffect(() => {
    if (mapViewStyle !== 'clusters' || !amenities.length) {
      setClusters([]);
      return;
    }
    const k = Math.max(2, Math.min(5, Math.ceil(amenities.length / 8)));
    setClusters(kMeansClusters(amenities, k));
  }, [amenities, mapViewStyle]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchAmenities = useCallback(
    async (loc: MapLocation, categories: CategoryId[], radius: number) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      setLoading(true);
      setAmenities([]);

      const radiusMeters = milesToMeters(radius);

      try {
        const settled = await Promise.allSettled(
          categories.map((catId) =>
            fetchGooglePlaces(catId, loc.latitude, loc.longitude, radiusMeters, controller.signal)
          )
        );

        if (controller.signal.aborted) return;

        const results: Amenity[] = [];
        let anyError = false;
        for (const r of settled) {
          if (r.status === 'fulfilled') {
            results.push(...r.value);
          } else if (r.reason?.name !== 'AbortError') {
            console.error('[fetchAmenities] category fetch failed:', r.reason);
            anyError = true;
          }
        }

        if (controller.signal.aborted) return;

        if (anyError && results.length === 0) {
          showToast('Could not load amenities — check browser console for details.');
          setLoading(false);
          return;
        }
        const seen = new Set<string>();
        const unique = results.filter((a) => {
          if (seen.has(a.id)) return false;
          seen.add(a.id);
          return true;
        });

        setAmenities(unique.sort((a, b) => a.distanceMiles - b.distanceMiles));
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          showToast('Failed to load amenities.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    []
  );

  const handleLocationSelect = useCallback(
    (loc: MapLocation) => {
      setLocation(loc);
      setSelectedId(null);
      fetchAmenities(loc, activeCategories, radiusMiles);
    },
    [activeCategories, radiusMiles, fetchAmenities]
  );

  const handleCategoriesChange = useCallback(
    (cats: CategoryId[]) => {
      setActiveCategories(cats);
      if (location) fetchAmenities(location, cats, radiusMiles);
    },
    [location, radiusMiles, fetchAmenities]
  );

  const handleRadiusChange = useCallback(
    (r: number) => {
      setRadiusMiles(r);
      if (location) fetchAmenities(location, activeCategories, r);
    },
    [location, activeCategories, fetchAmenities]
  );

  const handleRestore = useCallback(
    (saved: SavedMap) => {
      const loc: MapLocation = {
        address: saved.address,
        latitude: saved.latitude,
        longitude: saved.longitude,
      };
      const cats = saved.active_categories as CategoryId[];
      setLocation(loc);
      setActiveCategories(cats);
      setRadiusMiles(saved.radius_miles);
      setSelectedId(null);
      fetchAmenities(loc, cats, saved.radius_miles);
    },
    [fetchAmenities]
  );

  const handleSave = async () => {
    if (!location || !saveName.trim()) return;
    setSaving(true);
    const { error } = await supabase.from('saved_maps').insert({
      name: saveName.trim(),
      address: location.address,
      latitude: location.latitude,
      longitude: location.longitude,
      active_categories: activeCategories,
      radius_miles: radiusMiles,
    });
    setSaving(false);
    if (error) {
      showToast('Failed to save map.');
    } else {
      showToast('Map saved!');
      setSavePromptOpen(false);
      setSaveName('');
    }
  };

  if (!MAPBOX_TOKEN) {
    return (
      <div className="min-h-screen bg-ecr-cream flex items-center justify-center p-8">
        <div className="bg-white shadow-lg p-8 max-w-md w-full">
          <div className="flex items-center gap-3 mb-4">
            <AlertCircle className="text-amber-500" size={24} />
            <h2 className="text-lg font-semibold text-ecr-navy">Mapbox Token Required</h2>
          </div>
          <p className="text-sm text-ecr-stone leading-relaxed">
            Add your Mapbox public access token to{' '}
            <code className="bg-ecr-cream px-1 text-xs font-mono">.env</code>:
          </p>
          <pre className="bg-ecr-cream p-3 mt-3 text-xs font-mono text-ecr-navy overflow-x-auto">
            VITE_MAPBOX_TOKEN=pk.eyJ1IjoiLi4u
          </pre>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-ecr-cream overflow-hidden">
      {/* Header */}
      <header className="flex-shrink-0 bg-ecr-navy border-b border-ecr-navy-dark">
        <div className="flex items-center gap-6 px-5 py-3">
          {/* Logo */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <img src="/ECR_Logo.png" alt="ECR" className="h-9 w-auto" />
            <div className="w-px h-8 bg-ecr-navy-light" />
            <div>
              <p className="text-white text-sm font-semibold leading-tight tracking-wide">Amenity Intelligence</p>
              <p className="text-ecr-stone-light text-[10px] tracking-widest uppercase font-medium">Commercial Real Estate</p>
            </div>
          </div>

          {/* Search */}
          <div className="flex-1 min-w-0 max-w-xl">
            <AddressSearch
              token={MAPBOX_TOKEN}
              onSelect={handleLocationSelect}
              currentAddress={location?.address ?? ''}
            />
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
            {location && (
              <button
                onClick={() => setSavePromptOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 bg-ecr-navy-light text-ecr-stone-light hover:bg-ecr-navy-dark hover:text-white transition-colors text-xs font-medium uppercase tracking-wide"
              >
                <Bookmark size={14} />
                Save
              </button>
            )}
            <button
              onClick={() => setDrawerOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 bg-ecr-navy-light text-ecr-stone-light hover:bg-ecr-navy-dark hover:text-white transition-colors text-xs font-medium uppercase tracking-wide"
            >
              <BookOpen size={14} />
              Saved
            </button>
          </div>
        </div>

        {/* Category filter bar + view toggle */}
        <div className="px-5 py-2.5 border-t border-ecr-navy-light flex items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <CategoryFilter active={activeCategories} onChange={handleCategoriesChange} />
          </div>

          {/* Pins / Clusters toggle */}
          <div className="flex border border-ecr-navy-light overflow-hidden flex-shrink-0">
            <button
              onClick={() => setMapViewStyle('pins')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                mapViewStyle === 'pins'
                  ? 'bg-ecr-gold text-white'
                  : 'text-ecr-stone-light hover:text-white'
              }`}
            >
              <Pin size={11} />
              Pins
            </button>
            <div className="w-px bg-ecr-navy-light" />
            <button
              onClick={() => setMapViewStyle('clusters')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                mapViewStyle === 'clusters'
                  ? 'bg-ecr-gold text-white'
                  : 'text-ecr-stone-light hover:text-white'
              }`}
            >
              <Layers size={11} />
              Clusters
            </button>
          </div>
        </div>
      </header>

      {/* Main body */}
      <main className="flex-1 flex min-h-0">
        {/* Map */}
        <div className="flex-1 min-w-0 relative">
          <MapView
            token={MAPBOX_TOKEN}
            location={location}
            amenities={amenities}
            radiusMiles={radiusMiles}
            activeCategories={activeCategories}
            selectedAmenityId={selectedId}
            onAmenityClick={setSelectedId}
            viewStyle={mapViewStyle}
            clusters={clusters}
          />

          {!location && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="bg-white/90 backdrop-blur-sm shadow-lg px-8 py-6 text-center max-w-xs">
                <p className="text-ecr-navy font-semibold text-base mb-1">Enter a property address</p>
                <p className="text-ecr-stone text-sm">Search above to generate your amenity map</p>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="w-80 flex-shrink-0">
          <AmenitySidebar
            location={location}
            amenities={amenities}
            loading={loading}
            selectedId={selectedId}
            onSelect={setSelectedId}
            radiusMiles={radiusMiles}
            onRadiusChange={handleRadiusChange}
            sortBy={sortBy}
            onSortChange={setSortBy}
            activeCategories={activeCategories}
            viewStyle={mapViewStyle}
            clusters={clusters}
          />
        </div>
      </main>

      {/* Save prompt modal */}
      {savePromptOpen && (
        <div className="fixed inset-0 bg-ecr-navy/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-ecr-navy">Save this map</h3>
              <button onClick={() => setSavePromptOpen(false)} className="p-1 hover:bg-ecr-cream transition-colors text-ecr-stone">
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-ecr-stone mb-3 line-clamp-2">{location?.address}</p>
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              placeholder="e.g. 500 W 5th St — Pitch Draft"
              autoFocus
              className="w-full border border-ecr-cream-dark px-3 py-2.5 text-sm text-ecr-navy outline-none focus:border-ecr-gold focus:ring-2 focus:ring-ecr-gold/20 placeholder-ecr-stone-light"
            />
            <div className="flex gap-2 mt-4">
              <button onClick={() => setSavePromptOpen(false)} className="flex-1 py-2 border border-ecr-cream-dark text-sm text-ecr-stone hover:bg-ecr-cream transition-colors">
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!saveName.trim() || saving}
                className="flex-1 py-2 bg-ecr-gold text-white text-sm font-semibold hover:bg-ecr-gold-dark transition-colors disabled:opacity-40 disabled:cursor-not-allowed uppercase tracking-wide"
              >
                {saving ? 'Saving...' : 'Save Map'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved maps drawer */}
      <SavedMapsDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} onRestore={handleRestore} />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-ecr-navy text-white text-sm font-medium px-5 py-2.5 shadow-lg z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
