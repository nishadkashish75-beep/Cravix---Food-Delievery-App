import { useEffect, useMemo, useState } from "react";
import { UtensilsCrossed } from "lucide-react";
import { resolveFoodImageUrl } from "../data/seedCatalog";
const FoodImage = ({ src, alt, className = "" }) => {
  const primarySrc = useMemo(() => resolveFoodImageUrl(src, alt), [src, alt]);
  const fallbackSrc = useMemo(() => resolveFoodImageUrl("", alt), [alt]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setAttempt(0);
  }, [primarySrc]);
  const activeSrc = attempt === 0 ? primarySrc : attempt === 1 ? fallbackSrc : "";
  if (attempt >= 2 || !activeSrc) {
    return <div
      className={`flex flex-col items-center justify-center bg-gradient-to-br from-neutral-100 via-stone-100 to-neutral-200 dark:from-neutral-800 dark:via-neutral-900 dark:to-neutral-800 text-neutral-500 dark:text-neutral-400 p-4 text-center ${className}`}
      role="img"
      aria-label={alt}
    >
        <UtensilsCrossed className="w-7 h-7 mb-2 text-brand/70" strokeWidth={1.6} />
        <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300 line-clamp-2 max-w-[160px]">
          {alt}
        </span>
      </div>;
  }
  return <img
    src={activeSrc}
    alt={alt}
    referrerPolicy="no-referrer"
    decoding="async"
    onError={() => {
      if (attempt === 0 && fallbackSrc && fallbackSrc !== primarySrc) {
        setAttempt(1);
      } else {
        setAttempt(2);
      }
    }}
    className={`block ${className}`}
  />;
};
export {
  FoodImage
};
