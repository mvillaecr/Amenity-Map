import { useEffect, useState } from 'react';
import { X, Trash2, MapPin, Clock } from 'lucide-react';
import type { SavedMap } from '../types';
import { supabase } from '../lib/supabase';

interface Props {
  open: boolean;
  onClose: () => void;
  onRestore: (saved: SavedMap) => void;
}

export default function SavedMapsDrawer({ open, onClose, onRestore }: Props) {
  const [maps, setMaps] = useState<SavedMap[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    supabase
      .from('saved_maps')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setMaps((data as SavedMap[]) ?? []);
        setLoading(false);
      });
  }, [open]);

  const handleDelete = async (id: string) => {
    await supabase.from('saved_maps').delete().eq('id', id);
    setMaps((prev) => prev.filter((m) => m.id !== id));
  };

  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-ecr-navy/40 z-40 transition-opacity duration-200 ${
          open ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      />

      {/* Drawer */}
      <div
        className={`fixed top-0 right-0 h-full w-80 bg-white shadow-2xl z-50 flex flex-col transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-ecr-cream-dark">
          <div>
            <h2 className="text-sm font-semibold text-ecr-navy">Saved Maps</h2>
            <p className="text-xs text-ecr-stone mt-0.5">Reload past searches</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-ecr-cream transition-colors text-ecr-stone hover:text-ecr-navy"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-thin p-4">
          {loading && (
            <div className="flex flex-col gap-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-ecr-cream animate-pulse h-20" />
              ))}
            </div>
          )}

          {!loading && maps.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center py-16">
              <MapPin size={28} className="text-ecr-cream-dark mb-3" />
              <p className="text-sm text-ecr-stone">No saved maps yet</p>
              <p className="text-xs text-ecr-stone-light mt-1">
                Save a map to access it here later
              </p>
            </div>
          )}

          {!loading &&
            maps.map((m) => (
              <div
                key={m.id}
                className="border border-ecr-cream-dark p-3.5 mb-3 hover:border-ecr-gold/40 transition-colors group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ecr-navy truncate">{m.name}</p>
                    <p className="text-xs text-ecr-stone mt-1 line-clamp-2 leading-snug">
                      {m.address}
                    </p>
                    <div className="flex items-center gap-3 mt-2">
                      <span className="flex items-center gap-1 text-[10px] text-ecr-stone-light">
                        <Clock size={10} />
                        {formatDate(m.created_at)}
                      </span>
                      <span className="text-[10px] text-ecr-stone-light">
                        {m.radius_miles} mi radius
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDelete(m.id)}
                    className="p-1 text-ecr-stone-light hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100 flex-shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <button
                  onClick={() => {
                    onRestore(m);
                    onClose();
                  }}
                  className="mt-3 w-full text-xs font-semibold uppercase tracking-wide text-ecr-navy border border-ecr-cream-dark py-1.5 hover:bg-ecr-gold hover:text-white hover:border-ecr-gold transition-colors"
                >
                  Load this map
                </button>
              </div>
            ))}
        </div>
      </div>
    </>
  );
}
