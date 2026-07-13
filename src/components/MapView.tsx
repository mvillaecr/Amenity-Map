import { useEffect, useRef, useState, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import type { Amenity, CategoryId, MapLocation } from '../types';
import { CATEGORY_MAP } from '../lib/categories';
import type { GeoCluster } from '../lib/clusters';

export type MapViewStyle = 'pins' | 'clusters';

interface Props {
  token: string;
  location: MapLocation | null;
  amenities: Amenity[];
  radiusMiles: number;
  activeCategories: CategoryId[];
  selectedAmenityId: string | null;
  onAmenityClick: (id: string) => void;
  viewStyle?: MapViewStyle;
  clusters?: GeoCluster[];
}

const CATEGORY_ICONS: Record<CategoryId, string> = {
  coffee: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 5h-2V5h2v3zM4 19h16v2H4z"/></svg>`,
  dining: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z"/></svg>`,
  fitness: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M20.57 14.86L22 13.43 20.57 12 17 15.57 8.43 7 12 3.43 10.57 2 9.14 3.43 7.71 2 5.57 4.14 4.14 2.71 2.71 4.14l1.43 1.43L2 7.71l1.43 1.43L2 10.57 3.43 12 7 8.43 15.57 17 12 20.57 13.43 22l1.43-1.43L16.29 22l2.14-2.14 1.43 1.43 1.43-1.43-1.43-1.43L22 16.29z"/></svg>`,
  transit: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5V21h12v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm5.5-6H6V6h7v5zm5 6c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6h-5V6h5v5z"/></svg>`,
  hotel: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M7 13c1.66 0 3-1.34 3-3S8.66 7 7 7s-3 1.34-3 3 1.34 3 3 3zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9c0-2.21-1.79-4-4-4z"/></svg>`,
  park: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M17 12h2L12 2 5 12h2l-3.5 6H9v2h6v-2h5.5L17 12zm-5 4.2L9.8 16h4.4L12 16.2z"/></svg>`,
  retail: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M19 6h-2c0-2.76-2.24-5-5-5S7 3.24 7 6H5c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-7-3c1.66 0 3 1.34 3 3H9c0-1.66 1.34-3 3-3zm7 17H5V8h14v12z"/></svg>`,
};

// ── Layout constants ──────────────────────────────────────────────────────────

const BOX_W = 210;
const ROW_H = 18;
const BOX_VPAD = 20;
const BOX_GAP = 12;
const DOT_R = 6;

function boxHeight(n: number) {
  return BOX_VPAD + n * ROW_H;
}

// ── Pixel-space layout with collision avoidance ───────────────────────────────

interface BoxLayout {
  id: number;
  left: number;
  top: number;
  height: number;
  dotX: number;
  dotY: number;
}

interface StableOffset {
  id: number;
  dx: number; // box.left - dotX at layout time
  dy: number; // box.top  - dotY at layout time
  height: number;
}

function computeInitialLayout(clusters: GeoCluster[], map: mapboxgl.Map): BoxLayout[] {
  if (!clusters.length) return [];
  const el = map.getContainer();
  const W = el.offsetWidth;
  const H = el.offsetHeight;
  if (!W || !H) return [];

  const items = clusters.map((c) => {
    const pt = map.project([c.centroid.lng, c.centroid.lat] as [number, number]);
    const h = boxHeight(c.members.length);
    const dx = pt.x, dy = pt.y;

    // Place box into quadrant away from map center
    let bx = dx < W / 2 ? dx - BOX_W - 22 : dx + 22;
    let by = dy < H / 2 ? dy - h - 12 : dy + 12;

    bx = Math.max(4, Math.min(W - BOX_W - 4, bx));
    by = Math.max(4, Math.min(H - h - 4, by));

    return { id: c.id, bx, by, h, dotX: dx, dotY: dy };
  });

  // Push-apart simulation — resolve overlaps
  for (let iter = 0; iter < 150; iter++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const ox = Math.min(a.bx + BOX_W, b.bx + BOX_W) - Math.max(a.bx, b.bx);
        const oy = Math.min(a.by + a.h, b.by + b.h) - Math.max(a.by, b.by);
        if (ox > 0 && oy > 0) {
          moved = true;
          if (ox <= oy) {
            const push = ox / 2 + BOX_GAP / 2;
            if (a.bx <= b.bx) { a.bx -= push; b.bx += push; }
            else { a.bx += push; b.bx -= push; }
          } else {
            const push = oy / 2 + BOX_GAP / 2;
            if (a.by <= b.by) { a.by -= push; b.by += push; }
            else { a.by += push; b.by -= push; }
          }
          const W2 = W - BOX_W - 4;
          a.bx = Math.max(4, Math.min(W2, a.bx));
          a.by = Math.max(4, Math.min(H - a.h - 4, a.by));
          b.bx = Math.max(4, Math.min(W2, b.bx));
          b.by = Math.max(4, Math.min(H - b.h - 4, b.by));
        }
      }
    }
    if (!moved) break;
  }

  return items.map((item) => ({
    id: item.id,
    left: item.bx,
    top: item.by,
    height: item.h,
    dotX: item.dotX,
    dotY: item.dotY,
  }));
}

// Given stored offsets + current dot pixel positions, recompute layout
function applyOffsets(clusters: GeoCluster[], offsets: StableOffset[], map: mapboxgl.Map): BoxLayout[] {
  const el = map.getContainer();
  const W = el.offsetWidth;
  const H = el.offsetHeight;
  return offsets.map((s) => {
    const c = clusters.find((c) => c.id === s.id);
    if (!c) return null;
    const pt = map.project([c.centroid.lng, c.centroid.lat] as [number, number]);
    return {
      id: s.id,
      left: Math.max(4, Math.min(W - BOX_W - 4, pt.x + s.dx)),
      top: Math.max(4, Math.min(H - s.height - 4, pt.y + s.dy)),
      height: s.height,
      dotX: pt.x,
      dotY: pt.y,
    };
  }).filter(Boolean) as BoxLayout[];
}

// Returns the box-edge point closest to the dot, for the SVG connector
function boxEdgePoint(box: BoxLayout, dotX: number, dotY: number): [number, number] {
  const cx = box.left + BOX_W / 2;
  const cy = box.top + box.height / 2;
  const ddx = dotX - cx;
  const ddy = dotY - cy;
  if (Math.abs(ddx) >= Math.abs(ddy)) {
    const ex = ddx > 0 ? box.left + BOX_W : box.left;
    const ey = Math.abs(ddx) > 0 ? cy + ddy * ((BOX_W / 2) / Math.abs(ddx)) : cy;
    return [ex, ey];
  }
  const ey = ddy > 0 ? box.top + box.height : box.top;
  const ex = Math.abs(ddy) > 0 ? cx + ddx * ((box.height / 2) / Math.abs(ddy)) : cx;
  return [ex, ey];
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function MapView({
  token,
  location,
  amenities,
  radiusMiles,
  selectedAmenityId,
  onAmenityClick,
  viewStyle = 'pins',
  clusters = [],
}: Props) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const dotMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const subjectMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const popupRef = useRef<mapboxgl.Popup | null>(null);
  const stableOffsetsRef = useRef<StableOffset[]>([]);
  const rafRef = useRef<number>(0);
  const onAmenityClickRef = useRef(onAmenityClick);
  const [mapReady, setMapReady] = useState(false);
  const [boxLayout, setBoxLayout] = useState<BoxLayout[]>([]);

  useEffect(() => { onAmenityClickRef.current = onAmenityClick; }, [onAmenityClick]);

  // Init map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    mapboxgl.accessToken = token;

    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: 'mapbox://styles/mapbox/light-v11',
      center: [-97.7431, 30.2672],
      zoom: 13,
      attributionControl: false,
    });

    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-left');

    map.on('load', () => {
      map.addSource('radius', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'radius-fill', type: 'fill', source: 'radius', paint: { 'fill-color': '#C82228', 'fill-opacity': 0.07 } });
      map.addLayer({ id: 'radius-line', type: 'line', source: 'radius', paint: { 'line-color': '#C82228', 'line-width': 1.5, 'line-dasharray': [3, 3] } });
      setMapReady(true);
    });

    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, [token]);

  // Radius circle
  const updateRadius = useCallback((lat: number, lng: number, miles: number) => {
    const map = mapRef.current;
    if (!map || !map.getSource('radius')) return;
    const rm = miles * 1609.344;
    const coords = Array.from({ length: 65 }, (_, i) => {
      const a = (i / 64) * 2 * Math.PI;
      return [lng + (rm * Math.cos(a)) / (111320 * Math.cos((lat * Math.PI) / 180)), lat + (rm * Math.sin(a)) / 110540] as [number, number];
    });
    (map.getSource('radius') as mapboxgl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } }],
    });
  }, []);

  // Subject marker + fly
  useEffect(() => {
    if (!mapReady || !location || !mapRef.current) return;
    const map = mapRef.current;
    map.flyTo({ center: [location.longitude, location.latitude], zoom: 14.5, speed: 1.4 });
    subjectMarkerRef.current?.remove();
    const el = document.createElement('div');
    el.style.cssText = `width:18px;height:18px;background:#C82228;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.4);`;
    subjectMarkerRef.current = new mapboxgl.Marker({ element: el, anchor: 'center' })
      .setLngLat([location.longitude, location.latitude]).addTo(map);
    updateRadius(location.latitude, location.longitude, radiusMiles);
  }, [mapReady, location, radiusMiles, updateRadius]);

  useEffect(() => {
    if (!mapReady || !location) return;
    updateRadius(location.latitude, location.longitude, radiusMiles);
  }, [mapReady, location, radiusMiles, updateRadius]);

  // Pin markers (pins mode)
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();
    if (viewStyle !== 'pins') return;

    amenities.forEach((amenity) => {
      const cat = CATEGORY_MAP.get(amenity.category);
      if (!cat) return;
      const isSelected = amenity.id === selectedAmenityId;
      const size = isSelected ? 32 : 26;
      const el = document.createElement('div');
      el.style.cssText = `width:${size}px;height:${size}px;background:${isSelected ? cat.color : 'white'};color:${isSelected ? 'white' : cat.color};border:2px solid ${cat.color};display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 2px ${isSelected ? 8 : 4}px rgba(0,0,0,${isSelected ? 0.4 : 0.2});`;
      el.innerHTML = CATEGORY_ICONS[amenity.category] ?? '';
      el.title = amenity.name;
      el.addEventListener('click', () => onAmenityClick(amenity.id));
      const popup = new mapboxgl.Popup({ offset: 18, closeButton: false, closeOnClick: false })
        .setHTML(`<div style="font-weight:600;margin-bottom:2px;color:#3D4542">${amenity.name}</div><div style="color:${cat.color};font-size:11px;text-transform:uppercase;letter-spacing:0.05em">${cat.label}</div><div style="color:#757E7A;font-size:11px;margin-top:4px">${amenity.distanceMiles.toFixed(2)} mi &middot; ${amenity.walkMinutes} min walk</div>`);
      el.addEventListener('mouseenter', () => { popupRef.current?.remove(); popupRef.current = popup.setLngLat([amenity.longitude, amenity.latitude]).addTo(map); });
      el.addEventListener('mouseleave', () => { popupRef.current?.remove(); popupRef.current = null; });
      markersRef.current.set(amenity.id, new mapboxgl.Marker({ element: el }).setLngLat([amenity.longitude, amenity.latitude]).addTo(map));
    });
  }, [mapReady, amenities, selectedAmenityId, onAmenityClick, viewStyle]);

  // Pan to selected
  useEffect(() => {
    if (!mapReady || !selectedAmenityId || !mapRef.current) return;
    const amenity = amenities.find((a) => a.id === selectedAmenityId);
    if (!amenity) return;
    mapRef.current.easeTo({ center: [amenity.longitude, amenity.latitude], zoom: Math.max(mapRef.current.getZoom(), 15), duration: 600 });
  }, [mapReady, selectedAmenityId, amenities]);

  // ── Cluster overlay ──────────────────────────────────────────────────────────

  // Run full layout + store stable offsets (on cluster change or zoom end)
  const runFullLayout = useCallback(() => {
    if (!mapRef.current || !clusters.length) {
      stableOffsetsRef.current = [];
      setBoxLayout([]);
      return;
    }
    const layout = computeInitialLayout(clusters, mapRef.current);
    stableOffsetsRef.current = layout.map((b) => ({
      id: b.id,
      dx: b.left - b.dotX,
      dy: b.top - b.dotY,
      height: b.height,
    }));
    setBoxLayout(layout);
  }, [clusters]);

  // On every map move: translate boxes using stored offsets — no collision recalc
  const translateBoxes = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (!mapRef.current || !stableOffsetsRef.current.length) return;
      setBoxLayout(applyOffsets(clusters, stableOffsetsRef.current, mapRef.current));
    });
  }, [clusters]);

  // Dot markers for cluster centroids
  useEffect(() => {
    dotMarkersRef.current.forEach((m) => m.remove());
    dotMarkersRef.current = [];
    if (!mapReady || !mapRef.current || viewStyle !== 'clusters') return;
    const map = mapRef.current;
    clusters.forEach((c) => {
      const el = document.createElement('div');
      el.style.cssText = `width:12px;height:12px;background:#C82228;border:2px solid white;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.5);`;
      dotMarkersRef.current.push(
        new mapboxgl.Marker({ element: el, anchor: 'center' })
          .setLngLat([c.centroid.lng, c.centroid.lat]).addTo(map)
      );
    });
  }, [mapReady, clusters, viewStyle]);

  // Wire up map events + initial layout
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;

    if (viewStyle !== 'clusters' || !clusters.length) {
      stableOffsetsRef.current = [];
      setBoxLayout([]);
      cancelAnimationFrame(rafRef.current);
      return;
    }

    runFullLayout();
    map.on('move', translateBoxes);
    map.on('zoomend', runFullLayout);
    map.on('resize', runFullLayout);

    return () => {
      map.off('move', translateBoxes);
      map.off('zoomend', runFullLayout);
      map.off('resize', runFullLayout);
      cancelAnimationFrame(rafRef.current);
    };
  }, [mapReady, viewStyle, clusters, runFullLayout, translateBoxes]);

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="relative w-full h-full">
      <div ref={mapContainerRef} className="absolute inset-0" />

      {viewStyle === 'clusters' && mapReady && boxLayout.length > 0 && (
        <div className="absolute inset-0 overflow-hidden" style={{ pointerEvents: 'none', zIndex: 5 }}>
          {/* Connector lines */}
          <svg className="absolute inset-0 w-full h-full">
            {boxLayout.map((box) => {
              const [ex, ey] = boxEdgePoint(box, box.dotX, box.dotY);
              const ldx = box.dotX - ex;
              const ldy = box.dotY - ey;
              const len = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
              return (
                <line
                  key={box.id}
                  x1={ex} y1={ey}
                  x2={box.dotX - (ldx / len) * DOT_R}
                  y2={box.dotY - (ldy / len) * DOT_R}
                  stroke="#C82228"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                  opacity="0.6"
                />
              );
            })}
          </svg>

          {/* Cluster boxes */}
          {boxLayout.map((box) => {
            const cluster = clusters.find((c) => c.id === box.id);
            if (!cluster) return null;
            return (
              <div
                key={box.id}
                style={{
                  position: 'absolute',
                  left: box.left,
                  top: box.top,
                  width: BOX_W,
                  background: '#3D4542',
                  boxShadow: '0 4px 18px rgba(0,0,0,0.45)',
                  padding: '10px 13px',
                }}
              >
                {cluster.members.map((a) => {
                  const cat = CATEGORY_MAP.get(a.category);
                  return (
                    <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '1.5px 0' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: cat?.color ?? '#ccc', flexShrink: 0 }} />
                      <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: '#EDE8DF', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: BOX_W - 36 }}>
                        {a.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
