const VegBadge = ({ isVeg, size = "md" }) => {
  const boxSize = size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";
  const dotSize = size === "sm" ? "w-1.5 h-1.5" : "w-2 h-2";
  if (isVeg) {
    return <span
      title="Vegetarian"
      aria-label="Vegetarian"
      className={`inline-flex items-center justify-center shrink-0 border border-[#24963F] rounded-[3px] bg-white dark:bg-[#17191E] ${boxSize}`}
    >
        <span className={`rounded-full bg-[#24963F] ${dotSize}`} />
      </span>;
  }
  return <span
    title="Non-Vegetarian"
    aria-label="Non-Vegetarian"
    className={`inline-flex items-center justify-center shrink-0 border border-brand rounded-[3px] bg-white dark:bg-[#17191E] ${boxSize}`}
  >
      <span className={`rounded-full bg-brand ${dotSize}`} />
    </span>;
};
export {
  VegBadge
};
