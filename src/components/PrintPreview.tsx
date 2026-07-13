import { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, LayoutList, Map, Layers, Pin } from 'lucide-react';
import type { Amenity, CategoryId, MapLocation } from '../types';
import { CATEGORIES, CATEGORY_MAP } from '../lib/categories';
import MapView from './MapView';

interface Props {
  location: MapLocation;
  amenities: Amenity[];
  radiusMiles: number;
  activeCategories: CategoryId[];
  mapboxToken: string;
  selectedAmenityId: string | null;
  onAmenityClick: (id: string) => void;
  onClose: () => void;
}

// ── Layout constants (pixel space matching static map request) ────────────────
const MAP_W = 900;
const MAP_H = 580;
const BOX_W = 158;
const BOX_H_PER_ITEM = 17;
const BOX_H_BASE = 20;
const BOX_OVERFLOW_H = 14;
const BOX_GAP = 8;
const MAX_PER_BOX = 8;

const CATEGORY_ORDER = CATEGORIES.map((c) => c.id);

function estimateBoxH(n: number): number {
  const shown = Math.min(n, MAX_PER_BOX);
  return BOX_H_BASE + shown * BOX_H_PER_ITEM + (n > MAX_PER_BOX ? BOX_OVERFLOW_H : 0);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getZoom(r: number): number {
  return r <= 0.5 ? 14 : r <= 1 ? 13 : 12;
}

function buildStaticMapUrl(
  location: MapLocation,
  amenities: Amenity[],
  radiusMiles: number,
  token: string,
  showPins: boolean
): string {
  const zoom = getZoom(radiusMiles);
  const overlays = [`pin-l+C82228(${location.longitude},${location.latitude})`];
  if (showPins) {
    amenities.slice(0, 40).forEach((a) => {
      const cat = CATEGORY_MAP.get(a.category);
      const hex = cat ? cat.color.replace('#', '') : '888888';
      overlays.push(`pin-s+${hex}(${a.longitude},${a.latitude})`);
    });
  }
  return (
    `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/` +
    `${overlays.join(',')}/${location.longitude},${location.latitude},${zoom},0/` +
    `${MAP_W}x${MAP_H}@2x?access_token=${token}`
  );
}

function lngLatToPixel(
  lng: number,
  lat: number,
  centerLng: number,
  centerLat: number,
  zoom: number
): [number, number] {
  const scale = 512 * Math.pow(2, zoom);
  const toX = (v: number) => ((v + 180) / 360) * scale;
  const toY = (v: number) => {
    const s = Math.sin((v * Math.PI) / 180);
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
  };
  return [
    MAP_W / 2 + (toX(lng) - toX(centerLng)),
    MAP_H / 2 + (toY(lat) - toY(centerLat)),
  ];
}

// ── Geo clustering with overlap resolution ────────────────────────────────────

interface LayoutCluster {
  id: number;
  dotPctX: number;
  dotPctY: number;
  boxPctX: number;
  boxPctY: number;
  amenities: Amenity[];
}

function clusterAmenities(
  amenities: Amenity[],
  subjectLat: number,
  subjectLng: number,
  radiusMiles: number
): LayoutCluster[] {
  if (!amenities.length) return [];

  const zoom = getZoom(radiusMiles);
  const k = Math.max(2, Math.min(Math.ceil(amenities.length / MAX_PER_BOX), 9));
  const d = radiusMiles * 0.009;

  let seeds = Array.from({ length: k }, (_, i) => ({
    lat: subjectLat + d * Math.cos((2 * Math.PI * i) / k),
    lng: subjectLng + d * Math.sin((2 * Math.PI * i) / k),
  }));

  let assignments = amenities.map(() => 0);
  for (let iter = 0; iter < 12; iter++) {
    assignments = amenities.map((a) => {
      let minD = Infinity, best = 0;
      seeds.forEach((s, i) => {
        const d2 = (a.latitude - s.lat) ** 2 + (a.longitude - s.lng) ** 2;
        if (d2 < minD) { minD = d2; best = i; }
      });
      return best;
    });
    seeds = seeds.map((s, i) => {
      const m = amenities.filter((_, j) => assignments[j] === i);
      if (!m.length) return s;
      return {
        lat: m.reduce((acc, a) => acc + a.latitude, 0) / m.length,
        lng: m.reduce((acc, a) => acc + a.longitude, 0) / m.length,
      };
    });
  }

  type Raw = { dotX: number; dotY: number; bx: number; by: number; bh: number; members: Amenity[] };
  const raw: Raw[] = [];

  seeds.forEach((s, i) => {
    const members = amenities
      .filter((_, j) => assignments[j] === i)
      .sort((a, b) => {
        const diff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
        return diff !== 0 ? diff : a.distanceMiles - b.distanceMiles;
      });
    if (!members.length) return;

    const [px, py] = lngLatToPixel(s.lng, s.lat, subjectLng, subjectLat, zoom);
    const dotX = Math.max(0, Math.min(MAP_W, px));
    const dotY = Math.max(0, Math.min(MAP_H, py));
    const bh = estimateBoxH(members.length);
    let bx = dotX < MAP_W / 2 ? dotX + 18 : dotX - BOX_W - 18;
    let by = dotY < MAP_H / 2 ? dotY + 10 : dotY - bh - 10;
    bx = Math.max(2, Math.min(MAP_W - BOX_W - 2, bx));
    by = Math.max(2, Math.min(MAP_H - bh - 2, by));
    raw.push({ dotX, dotY, bx, by, bh, members });
  });

  for (let iter = 0; iter < 80; iter++) {
    for (let i = 0; i < raw.length; i++) {
      for (let j = i + 1; j < raw.length; j++) {
        const a = raw[i], b = raw[j];
        const ox = Math.min(a.bx + BOX_W, b.bx + BOX_W) - Math.max(a.bx, b.bx);
        const oy = Math.min(a.by + a.bh, b.by + b.bh) - Math.max(a.by, b.by);
        if (ox > 0 && oy > 0) {
          if (ox <= oy) {
            const push = ox / 2 + BOX_GAP;
            const sign = a.bx <= b.bx ? 1 : -1;
            a.bx -= sign * push;
            b.bx += sign * push;
          } else {
            const push = oy / 2 + BOX_GAP;
            const sign = a.by <= b.by ? 1 : -1;
            a.by -= sign * push;
            b.by += sign * push;
          }
          a.bx = Math.max(2, Math.min(MAP_W - BOX_W - 2, a.bx));
          a.by = Math.max(2, Math.min(MAP_H - a.bh - 2, a.by));
          b.bx = Math.max(2, Math.min(MAP_W - BOX_W - 2, b.bx));
          b.by = Math.max(2, Math.min(MAP_H - b.bh - 2, b.by));
        }
      }
    }
  }

  return raw.map((r, id) => ({
    id,
    dotPctX: (r.dotX / MAP_W) * 100,
    dotPctY: (r.dotY / MAP_H) * 100,
    boxPctX: (r.bx / MAP_W) * 100,
    boxPctY: (r.by / MAP_H) * 100,
    amenities: r.members,
  }));
}

// ── Component ─────────────────────────────────────────────────────────────────

type ViewMode = 'report' | 'flyer';
type FlyerStyle = 'pins' | 'clusters' | 'interactive';

export default function PrintPreview({
  location,
  amenities,
  radiusMiles,
  activeCategories,
  mapboxToken,
  selectedAmenityId,
  onAmenityClick,
  onClose,
}: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>('report');
  const [flyerStyle, setFlyerStyle] = useState<FlyerStyle>('interactive');

  useEffect(() => {
    document.body.classList.add('print-open');
    return () => document.body.classList.remove('print-open');
  }, []);

  // Landscape print CSS for flyer mode
  useEffect(() => {
    if (viewMode !== 'flyer') return;
    const el = document.createElement('style');
    el.id = 'print-landscape';
    el.textContent = '@media print { @page { size: landscape; margin: 0.4in; } }';
    document.head.appendChild(el);
    return () => el.remove();
  }, [viewMode]);

  const grouped = activeCategories
    .map((catId) => ({
      cat: CATEGORY_MAP.get(catId)!,
      items: amenities
        .filter((a) => a.category === catId)
        .sort((a, b) => a.distanceMiles - b.distanceMiles),
    }))
    .filter((g) => g.cat && g.items.length > 0);

  const reportMapUrl = buildStaticMapUrl(location, amenities, radiusMiles, mapboxToken, true);
  const pinsMapUrl = buildStaticMapUrl(location, amenities, radiusMiles, mapboxToken, true);
  const clusterMapUrl = buildStaticMapUrl(location, amenities, radiusMiles, mapboxToken, false);

  const clusters = useMemo(
    () => clusterAmenities(amenities, location.latitude, location.longitude, radiusMiles),
    [amenities, location.latitude, location.longitude, radiusMiles]
  );

  const today = new Date().toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  });
  const cols = Math.min(grouped.length, 3);

  // ── Flyer compact header ──────────────────────────────────────────────────

  const FlyerHeader = (
    <div className="flex items-center gap-4 px-5 py-3 bg-ecr-navy flex-shrink-0">
      <img src="/ECR_Logo.png" alt="ECR" className="h-9 w-auto flex-shrink-0" />
      <div className="w-px h-6 bg-ecr-navy-light flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-white font-bold text-sm leading-tight truncate">{location.address}</p>
        <p className="text-ecr-stone-light text-[10px] mt-0.5 tracking-wide">
          {radiusMiles} mi radius &middot; {amenities.length} amenities &middot; {grouped.length} categories
        </p>
      </div>
      <div className="flex-shrink-0 text-right">
        <p className="text-[9px] text-ecr-stone-light uppercase tracking-widest">Generated</p>
        <p className="text-xs font-semibold text-white mt-0.5">{today}</p>
      </div>
    </div>
  );

  // ── Flyer category legend + footer ────────────────────────────────────────

  const FlyerFooter = (
    <div className="flex items-center justify-between px-5 py-2 border-t border-ecr-cream-dark bg-ecr-cream/60 flex-shrink-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {grouped.map(({ cat, items }) => (
          <div key={cat.id} className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 flex-shrink-0 inline-block" style={{ background: cat.color }} />
            <span className="text-[10px] font-semibold text-ecr-navy">{cat.label}</span>
            <span className="text-[10px] text-ecr-stone-light">({items.length})</span>
          </div>
        ))}
      </div>
      <p className="text-[8px] text-ecr-stone-light tracking-wide flex-shrink-0 ml-4">
        ECR Amenity Intelligence &middot; Map tiles by Mapbox
      </p>
    </div>
  );

  // ── Flyer: Pins (static map with colored pins) ────────────────────────────

  const FlyerPins = (
    <div className="max-w-[960px] mx-auto w-full flex flex-col">
      {FlyerHeader}
      <img
        src={pinsMapUrl}
        alt={`Amenity map — ${location.address}`}
        className="w-full block"
        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
      />
      {FlyerFooter}
    </div>
  );

  // ── Flyer: Clusters (callout boxes on clean map) ──────────────────────────

  const FlyerClusters = (
    <div className="max-w-[960px] mx-auto w-full flex flex-col">
      {FlyerHeader}
      <div
        className="relative w-full"
        style={{ paddingBottom: `${(MAP_H / MAP_W) * 100}%` }}
      >
        <img
          src={clusterMapUrl}
          alt={`Amenity flyer — ${location.address}`}
          className="absolute inset-0 w-full h-full object-cover"
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
        />
        {clusters.map((cluster) => {
          const displayed = cluster.amenities.slice(0, MAX_PER_BOX);
          const overflow = cluster.amenities.length - displayed.length;
          const BOX_W_PCT = (BOX_W / MAP_W) * 100;
          return (
            <div key={cluster.id}>
              <div
                className="absolute z-10 rounded-full border-2 border-white"
                style={{
                  width: 13, height: 13,
                  background: '#C82228',
                  boxShadow: '0 1px 6px rgba(0,0,0,0.55)',
                  left: `${cluster.dotPctX}%`,
                  top: `${cluster.dotPctY}%`,
                  transform: 'translate(-50%, -50%)',
                }}
              />
              <div
                className="absolute z-20"
                style={{
                  left: `${cluster.boxPctX}%`,
                  top: `${cluster.boxPctY}%`,
                  width: `${BOX_W_PCT}%`,
                  background: '#1A2B3C',
                  boxShadow: '0 3px 16px rgba(0,0,0,0.55)',
                }}
              >
                <div className="px-2.5 py-2">
                  {displayed.map((amenity, idx) => {
                    const cat = CATEGORY_MAP.get(amenity.category)!;
                    const prev = idx > 0 ? displayed[idx - 1] : null;
                    const showDivider = prev !== null && amenity.category !== prev.category;
                    return (
                      <div key={amenity.id}>
                        {showDivider && (
                          <div className="my-1" style={{ borderTop: '1px solid rgba(255,255,255,0.1)' }} />
                        )}
                        <div className="flex items-start gap-1 py-px">
                          <span className="flex-shrink-0 text-[6.5px] leading-[14px]" style={{ color: cat.color }}>▶</span>
                          <span className="text-[9.5px] font-semibold uppercase tracking-wide leading-[13px]" style={{ color: '#EDE8DF' }}>
                            {amenity.name}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {overflow > 0 && (
                    <p className="text-[8px] text-center mt-1 tracking-wide" style={{ color: 'rgba(237,232,223,0.4)' }}>
                      +{overflow} more
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {FlyerFooter}
    </div>
  );

  // ── Flyer: Interactive (live map, screen only) ────────────────────────────

  const FlyerInteractive = (
    <div className="max-w-[960px] mx-auto w-full flex flex-col">
      {/* Screen-only indicator */}
      <div className="no-print flex items-center gap-2 px-5 py-2 bg-amber-50 border-b border-amber-200">
        <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
        <p className="text-[11px] text-amber-700 font-medium">
          Interactive view is screen-only — printing will use the Pins layout
        </p>
      </div>
      {FlyerHeader}
      {/* Interactive map fills remaining height */}
      <div className="no-print flex-1" style={{ height: 'calc(100vh - 230px)', minHeight: 400 }}>
        <MapView
          token={mapboxToken}
          location={location}
          amenities={amenities}
          radiusMiles={radiusMiles}
          activeCategories={activeCategories}
          selectedAmenityId={selectedAmenityId}
          onAmenityClick={onAmenityClick}
        />
      </div>
      {/* Print fallback: Pins image, hidden on screen */}
      <img
        src={pinsMapUrl}
        alt={`Amenity map — ${location.address}`}
        className="print-only w-full block"
        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
      />
      {FlyerFooter}
    </div>
  );

  // ── Report view ───────────────────────────────────────────────────────────

  const ReportView = (
    <div className="print-page max-w-[960px] mx-auto px-10 py-8">
      <div className="flex items-center justify-between mb-6 pb-5 border-b-2 border-ecr-navy">
        <div className="flex items-center gap-4">
          <img src="/ECR_Logo.png" alt="ECR" className="h-12 w-auto flex-shrink-0" />
          <div>
            <h1 className="text-[22px] font-bold text-ecr-navy leading-tight">Amenity Intelligence Report</h1>
            <p className="text-[10px] text-ecr-stone tracking-widest uppercase mt-0.5 font-medium">
              Commercial Real Estate Analysis
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] text-ecr-stone uppercase tracking-widest font-medium">Generated</p>
          <p className="text-sm font-semibold text-ecr-navy mt-0.5">{today}</p>
        </div>
      </div>

      <div className="mb-5">
        <p className="text-[10px] text-ecr-stone uppercase tracking-widest font-semibold mb-1">Subject Property</p>
        <h2 className="text-xl font-bold text-ecr-navy leading-snug">{location.address}</h2>
        <div className="flex items-center gap-6 mt-2.5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 flex-shrink-0 inline-block" style={{ background: '#C82228' }} />
            <span className="text-xs text-ecr-stone font-medium">{radiusMiles} mi radius</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-ecr-navy flex-shrink-0 inline-block" />
            <span className="text-xs text-ecr-stone font-medium">{amenities.length} amenities found</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-ecr-stone-light flex-shrink-0 inline-block" />
            <span className="text-xs text-ecr-stone font-medium">{grouped.length} categories active</span>
          </div>
        </div>
      </div>

      <div className="mb-5 overflow-hidden border border-ecr-cream-dark shadow-sm">
        <img
          src={reportMapUrl}
          alt={`Amenity map — ${location.address}`}
          className="w-full block"
          style={{ maxHeight: '460px', objectFit: 'cover' }}
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-6 pb-4 border-b border-ecr-cream-dark">
        {grouped.map(({ cat, items }) => (
          <div key={cat.id} className="flex items-center gap-1.5">
            <span className="w-3 h-3 flex-shrink-0 inline-block" style={{ background: cat.color }} />
            <span className="text-xs font-semibold text-ecr-navy">{cat.label}</span>
            <span className="text-xs text-ecr-stone-light">({items.length})</span>
          </div>
        ))}
      </div>

      <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {grouped.map(({ cat, items }) => {
          const displayed = items.slice(0, 8);
          const overflow = items.length - displayed.length;
          return (
            <div key={cat.id} style={{ breakInside: 'avoid' }}>
              <div className="flex items-center justify-between px-3 py-2.5" style={{ background: cat.color }}>
                <span className="text-xs font-bold text-white uppercase tracking-wider">{cat.label}</span>
                <span className="text-xs text-white/75 font-semibold">{items.length} places</span>
              </div>
              <div className="border border-t-0 overflow-hidden" style={{ borderColor: `${cat.color}33` }}>
                {displayed.map((amenity, idx) => (
                  <div
                    key={amenity.id}
                    className="flex items-center gap-2 px-3 py-2.5"
                    style={{ background: idx % 2 === 0 ? 'white' : cat.bgColor }}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-semibold text-ecr-navy leading-tight truncate">{amenity.name}</p>
                    </div>
                    <div className="flex-shrink-0 text-right">
                      <p className="text-[11px] font-bold leading-tight" style={{ color: cat.color }}>
                        {amenity.distanceMiles.toFixed(2)} mi
                      </p>
                      <p className="text-[9px] text-ecr-stone-light leading-tight mt-0.5">
                        {amenity.walkMinutes} min walk
                      </p>
                    </div>
                  </div>
                ))}
                {overflow > 0 && (
                  <div className="px-3 py-2 text-center" style={{ background: cat.bgColor }}>
                    <p className="text-[10px] font-medium" style={{ color: cat.color }}>
                      + {overflow} more within radius
                    </p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-8 pt-4 border-t border-ecr-cream-dark flex items-center justify-between">
        <p className="text-[9px] text-ecr-stone-light tracking-wide">
          Confidential — For client use only &middot; ECR Amenity Intelligence &middot; {today}
        </p>
        <p className="text-[9px] text-ecr-stone-light tracking-wide">
          Data via Google Places API &middot; Map tiles by Mapbox
        </p>
      </div>
    </div>
  );

  // ── Root ──────────────────────────────────────────────────────────────────

  const content = (
    <div className="print-root fixed inset-0 z-[100] bg-white overflow-auto flex flex-col">
      {/* Toolbar */}
      <div className="no-print flex-shrink-0 bg-ecr-navy flex items-center justify-between px-6 py-3 shadow-lg">
        <div className="flex items-center gap-3 min-w-0">
          <img src="/ECR_Logo.png" alt="ECR" className="h-8 w-auto flex-shrink-0" />
          <div className="w-px h-6 bg-ecr-navy-light flex-shrink-0" />
          <span className="text-white text-sm font-semibold tracking-wide flex-shrink-0">Print Preview</span>
          <span className="text-ecr-stone-light text-xs truncate">— {location.address}</span>
        </div>

        <div className="flex items-center gap-3 flex-shrink-0">
          {/* Report / Flyer toggle */}
          <div className="flex border border-ecr-navy-light overflow-hidden">
            <button
              onClick={() => setViewMode('report')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'report' ? 'bg-ecr-gold text-white' : 'text-ecr-stone-light hover:text-white'
              }`}
            >
              <LayoutList size={12} />
              Report
            </button>
            <div className="w-px bg-ecr-navy-light" />
            <button
              onClick={() => setViewMode('flyer')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'flyer' ? 'bg-ecr-gold text-white' : 'text-ecr-stone-light hover:text-white'
              }`}
            >
              <Map size={12} />
              Flyer
            </button>
          </div>

          {/* Flyer style sub-toggle — only visible when Flyer is active */}
          {viewMode === 'flyer' && (
            <div className="flex border border-ecr-navy-light overflow-hidden">
              <button
                onClick={() => setFlyerStyle('interactive')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                  flyerStyle === 'interactive' ? 'bg-ecr-slate text-white' : 'text-ecr-stone-light hover:text-white'
                }`}
              >
                <Map size={11} />
                Interactive
              </button>
              <div className="w-px bg-ecr-navy-light" />
              <button
                onClick={() => setFlyerStyle('pins')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                  flyerStyle === 'pins' ? 'bg-ecr-slate text-white' : 'text-ecr-stone-light hover:text-white'
                }`}
              >
                <Pin size={11} />
                Pins
              </button>
              <div className="w-px bg-ecr-navy-light" />
              <button
                onClick={() => setFlyerStyle('clusters')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                  flyerStyle === 'clusters' ? 'bg-ecr-slate text-white' : 'text-ecr-stone-light hover:text-white'
                }`}
              >
                <Layers size={11} />
                Clusters
              </button>
            </div>
          )}

          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 bg-ecr-gold text-white text-sm font-semibold hover:bg-ecr-gold-dark transition-colors uppercase tracking-wide"
          >
            <Printer size={14} />
            Print / PDF
          </button>
          <button
            onClick={onClose}
            className="flex items-center gap-2 px-3 py-2 bg-ecr-navy-light text-ecr-stone-light text-sm hover:bg-ecr-navy-dark transition-colors"
          >
            <X size={14} />
            Close
          </button>
        </div>
      </div>

      {/* Page content */}
      <div className="flex-1 overflow-auto">
        {viewMode === 'report' && ReportView}
        {viewMode === 'flyer' && flyerStyle === 'pins' && FlyerPins}
        {viewMode === 'flyer' && flyerStyle === 'clusters' && FlyerClusters}
        {viewMode === 'flyer' && flyerStyle === 'interactive' && FlyerInteractive}
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
