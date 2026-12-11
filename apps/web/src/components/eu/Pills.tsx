"use client";

// A row of big, tappable choice buttons (one selected). Used by the simple /zashto widgets instead of a
// <select>: every option is visible at once, so people see what they can compare without opening a menu.
export function Pills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`min-h-11 rounded-full border px-4 text-base transition-colors ${
              on ? "border-primary bg-primary font-semibold text-white" : "border-control bg-bg hover:bg-bg2"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
