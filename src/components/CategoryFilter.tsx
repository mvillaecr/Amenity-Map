import { CATEGORIES } from '../lib/categories';
import type { CategoryId } from '../types';
import {
  Coffee,
  UtensilsCrossed,
  Dumbbell,
  Train,
  Hotel,
  Trees,
  ShoppingBag,
} from 'lucide-react';

const ICONS: Record<CategoryId, React.ReactNode> = {
  coffee: <Coffee size={12} />,
  dining: <UtensilsCrossed size={12} />,
  fitness: <Dumbbell size={12} />,
  transit: <Train size={12} />,
  hotel: <Hotel size={12} />,
  park: <Trees size={12} />,
  retail: <ShoppingBag size={12} />,
};

interface Props {
  active: CategoryId[];
  onChange: (active: CategoryId[]) => void;
}

export default function CategoryFilter({ active, onChange }: Props) {
  const toggle = (id: CategoryId) => {
    onChange(
      active.includes(id) ? active.filter((c) => c !== id) : [...active, id]
    );
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {CATEGORIES.map((cat) => {
        const isActive = active.includes(cat.id);
        return (
          <button
            key={cat.id}
            onClick={() => toggle(cat.id)}
            style={
              isActive
                ? { background: cat.color, borderColor: cat.color, color: 'white' }
                : { background: 'transparent', borderColor: 'rgba(255,255,255,0.4)', color: 'rgba(255,255,255,0.65)' }
            }
            className="flex items-center gap-1.5 px-2.5 py-1.5 border text-xs font-semibold transition-all hover:opacity-90 select-none uppercase tracking-wide"
          >
            {ICONS[cat.id]}
            {cat.label}
          </button>
        );
      })}
    </div>
  );
}
