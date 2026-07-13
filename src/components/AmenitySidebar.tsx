import { useEffect, useRef, useState } from 'react';
import { ArrowUpDown, MapPin, Copy, Check } from 'lucide-react';
import type { Amenity, CategoryId, MapLocation } from '../types';
import { CATEGORY_MAP, RADIUS_OPTIONS } from '../lib/categories';
import type { GeoCluster } from '../lib/clusters';

interface Props {
  location: MapLocation | null;
  amenities: Amenity[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  radiusMiles: number;
  onRadiusChange: (r: number) => void;
  sortBy: 'distance' | 'category';
  onSortChange: (s: 'distance' | 'category') => void;
  activeCategories: CategoryId[];
  viewStyle?: 'pins' | 'clusters';
  clusters?: GeoCluster[];
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handle = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={handle}
      className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-ecr-stone-light hover:text-ecr-cream transition-colors"
    >
      {copied ? <Check size={10} /> : <Copy size={10} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

export default function AmenitySidebar({
  location,
  amenities,
  loading,
  selectedId,
  onSelect,
  radiusMiles,
  onRadiusChange,
  sortBy,
  onSortChange,
  activeCategories,
  viewStyle = 'pins',
  clusters = [],
}: Props) {
  const selectedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selectedId]);

  const sorted = [...amenities].sort((a, b) => {
    if (sortBy === 'category') {
      const catDiff = a.category.localeCompare(b.category);
      return catDiff !== 0 ? catDiff : a.distanceMiles - b.distanceMiles;
    }
    return a.distanceMiles - b.distanceMiles;
  });

  const showClusters = viewStyle === 'clusters' && clusters.length > 0;

  return (
    <div className="flex flex-col h-full bg-white border-l border-ecr-cream-dark">
      {/* Header */}
      <div className="px-5 py-4 border-b border-ecr-cream-dark">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {location ? (
              <>
                <p className="text-[10px] font-semibold tracking-widest text-ecr-stone uppercase mb-1">
                  Subject Property
                </p>
                <p className="text-sm font-semibold text-ecr-navy leading-snug line-clamp-2">
                  {location.address}
                </p>
              </>
            ) : (
              <p className="text-sm text-ecr-stone">No address selected</p>
            )}
          </div>
          {location && (
            <div className="flex-shrink-0 bg-ecr-navy text-ecr-cream px-3 py-2 text-center min-w-[56px]">
              <p className="text-lg font-bold leading-none">{amenities.length}</p>
              <p className="text-[9px] font-semibold tracking-wide mt-0.5 uppercase">places</p>
            </div>
          )}
        </div>

        {location && (
          <div className="flex items-center justify-between mt-3">
            <div className="flex items-center gap-1 bg-ecr-cream p-0.5">
              {RADIUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => onRadiusChange(opt.value)}
                  className={`px-2.5 py-1 text-xs font-medium transition-all ${
                    radiusMiles === opt.value
                      ? 'bg-ecr-navy text-ecr-cream'
                      : 'text-ecr-stone hover:text-ecr-navy'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {!showClusters && (
              <button
                onClick={() => onSortChange(sortBy === 'distance' ? 'category' : 'distance')}
                className="flex items-center gap-1.5 text-xs text-ecr-stone hover:text-ecr-navy transition-colors"
              >
                <ArrowUpDown size={12} />
                <span className="capitalize">{sortBy}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* List area */}
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        {!location && (
          <div className="flex flex-col items-center justify-center h-full text-center px-8 py-12">
            <MapPin size={32} className="text-ecr-cream-dark mb-4" />
            <p className="text-sm font-medium text-ecr-stone">Enter a property address</p>
            <p className="text-xs text-ecr-stone-light mt-1">
              Amenities will appear here once you search
            </p>
          </div>
        )}

        {location && loading && (
          <div className="flex flex-col gap-3 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="w-9 h-9 bg-ecr-cream-dark flex-shrink-0" />
                <div className="flex-1">
                  <div className="h-3 bg-ecr-cream-dark w-3/4 mb-1.5" />
                  <div className="h-2.5 bg-ecr-cream w-1/2" />
                </div>
                <div className="h-3 bg-ecr-cream-dark w-10" />
              </div>
            ))}
          </div>
        )}

        {location && !loading && amenities.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center px-8 py-12">
            <p className="text-sm font-medium text-ecr-stone">No amenities found</p>
            <p className="text-xs text-ecr-stone-light mt-1">
              Try increasing the radius or selecting more categories
            </p>
          </div>
        )}

        {/* ── Clusters view ── */}
        {!loading && showClusters && (
          <div className="divide-y divide-ecr-cream-dark">
            {clusters.map((cluster, idx) => (
              <div key={cluster.id} className="bg-ecr-navy">
                {/* Cluster header */}
                <div className="flex items-center justify-between px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-ecr-gold flex items-center justify-center text-[9px] font-bold text-white flex-shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-[10px] font-semibold text-ecr-stone-light uppercase tracking-widest">
                      {cluster.members.length} venue{cluster.members.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                  <CopyButton text={cluster.members.map((m) => m.name).join('\n')} />
                </div>

                {/* Members */}
                <div className="bg-white">
                  {cluster.members.map((a) => {
                    const cat = CATEGORY_MAP.get(a.category);
                    return (
                      <div
                        key={a.id}
                        className="flex items-center gap-2.5 px-4 py-2.5 border-b border-ecr-cream/60 last:border-0 select-text"
                      >
                        <span
                          style={{ background: cat?.color ?? '#888' }}
                          className="w-2 h-2 rounded-full flex-shrink-0"
                        />
                        <span className="text-xs font-semibold text-ecr-navy leading-snug flex-1 min-w-0">
                          {a.name}
                        </span>
                        <span className="text-[10px] text-ecr-stone flex-shrink-0">
                          {a.distanceMiles.toFixed(2)} mi
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Pins view ── */}
        {!loading && !showClusters &&
          sorted.map((amenity) => {
            const cat = CATEGORY_MAP.get(amenity.category);
            if (!cat) return null;
            const isSelected = amenity.id === selectedId;
            return (
              <div
                key={amenity.id}
                ref={isSelected ? selectedRef : null}
                onClick={() => onSelect(amenity.id)}
                className={`flex items-center gap-3 px-5 py-3.5 cursor-pointer transition-colors border-b border-ecr-cream/60 ${
                  isSelected ? 'bg-ecr-cream' : 'hover:bg-ecr-cream/50'
                }`}
              >
                <div
                  style={{
                    background: isSelected ? cat.color : cat.bgColor,
                    color: isSelected ? 'white' : cat.color,
                    border: `1.5px solid ${cat.color}`,
                  }}
                  className="w-9 h-9 flex items-center justify-center text-xs font-bold flex-shrink-0 transition-colors"
                >
                  {cat.letter}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-ecr-navy truncate leading-tight">
                    {amenity.name}
                  </p>
                  <p className="text-xs text-ecr-stone mt-0.5 truncate">
                    <span
                      style={{ color: cat.color }}
                      className="font-medium uppercase tracking-wide text-[10px]"
                    >
                      {cat.label}
                    </span>
                    {amenity.address && (
                      <span className="text-ecr-stone-light"> · {amenity.address}</span>
                    )}
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-xs font-semibold text-ecr-navy">
                    {amenity.distanceMiles.toFixed(2)} mi
                  </p>
                  <p className="text-[10px] text-ecr-stone mt-0.5">{amenity.walkMinutes} min</p>
                </div>
              </div>
            );
          })}
      </div>

      {/* Footer */}
      {location && !loading && amenities.length > 0 && (
        <div className="px-5 py-3 border-t border-ecr-cream-dark bg-ecr-cream/50">
          <p className="text-[10px] text-ecr-stone tracking-wide uppercase">
            {activeCategories.length} categor{activeCategories.length === 1 ? 'y' : 'ies'} &middot;{' '}
            {amenities.length} shown &middot; {radiusMiles} mi radius
          </p>
        </div>
      )}
    </div>
  );
}
