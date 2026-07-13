import { useEffect, useRef, useState, KeyboardEvent } from 'react';
import { Search, MapPin, X } from 'lucide-react';
import type { MapLocation } from '../types';

interface Suggestion {
  id: string;
  place_name: string;
  center: [number, number];
}

interface Props {
  token: string;
  onSelect: (location: MapLocation) => void;
  currentAddress: string;
}

export default function AddressSearch({ token, onSelect, currentAddress }: Props) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (currentAddress && !focused) {
      setQuery(currentAddress);
    }
  }, [currentAddress, focused]);

  const fetchSuggestions = async (value: string) => {
    if (value.length < 3) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    try {
      const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(value)}.json?access_token=${token}&autocomplete=true&types=address,place,poi&country=US&limit=6`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.features) {
        setSuggestions(
          data.features.map((f: any) => ({
            id: f.id,
            place_name: f.place_name,
            center: f.center,
          }))
        );
        setOpen(true);
        setActiveIndex(-1);
      }
    } catch {
      setSuggestions([]);
    }
  };

  const handleChange = (value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchSuggestions(value), 250);
  };

  const handleSelect = (s: Suggestion) => {
    setQuery(s.place_name);
    setSuggestions([]);
    setOpen(false);
    onSelect({
      address: s.place_name,
      longitude: s.center[0],
      latitude: s.center[1],
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, -1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      handleSelect(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const clear = () => {
    setQuery('');
    setSuggestions([]);
    setOpen(false);
    inputRef.current?.focus();
  };

  return (
    <div className="relative w-full max-w-xl">
      <div className={`flex items-center gap-2 bg-white border px-3 py-2.5 transition-all ${
        focused ? 'border-ecr-gold ring-2 ring-ecr-gold/20' : 'border-ecr-cream-dark'
      }`}>
        <Search size={16} className="text-ecr-stone flex-shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Enter a property address..."
          className="flex-1 outline-none text-sm text-ecr-navy placeholder-ecr-stone-light bg-transparent"
        />
        {query && (
          <button onClick={clear} className="text-ecr-stone hover:text-ecr-navy transition-colors">
            <X size={14} />
          </button>
        )}
      </div>

      {open && suggestions.length > 0 && (
        <ul className="absolute top-full left-0 right-0 mt-1 bg-white border border-ecr-cream-dark shadow-lg overflow-hidden z-50">
          {suggestions.map((s, i) => (
            <li
              key={s.id}
              onMouseDown={() => handleSelect(s)}
              className={`flex items-start gap-3 px-3 py-2.5 cursor-pointer transition-colors text-sm ${
                i === activeIndex ? 'bg-ecr-cream' : 'hover:bg-ecr-cream/60'
              }`}
            >
              <MapPin size={14} className="text-ecr-gold mt-0.5 flex-shrink-0" />
              <span className="text-ecr-navy leading-snug">{s.place_name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
