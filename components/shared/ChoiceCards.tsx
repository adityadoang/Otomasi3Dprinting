import { cn } from "@/lib/utils";

export type Choice = {
  value: string;
  label: string;
  note?: string;
  image?: React.ReactNode;
  disabled?: boolean;
};

/** Pilihan tunggal berbentuk kartu; tetap radio biasa untuk keyboard. */
export function ChoiceCards({
  legend,
  name,
  choices,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  choices: Choice[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {choices.map((choice) => (
          <label
            key={choice.value}
            className={cn(
              "relative rounded-xl border border-neutral-300 px-4 py-3 text-sm transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              choice.image && "flex flex-col items-center text-center",
              choice.disabled
                ? "cursor-not-allowed bg-neutral-100 text-ink-soft"
                : "cursor-pointer hover:border-neutral-400",
              value === choice.value &&
                "border-ink ring-1 ring-ink hover:border-ink"
            )}
          >
            <input
              type="radio"
              name={name}
              value={choice.value}
              checked={value === choice.value}
              disabled={choice.disabled}
              onChange={() => onChange(choice.value)}
              className="sr-only"
            />
            {choice.image}
            <span
              className={cn(
                "block",
                value === choice.value ? "font-semibold" : "font-medium"
              )}
            >
              {choice.label}
            </span>
            {choice.note && (
              <span className="mt-0.5 block text-xs text-ink-soft">
                {choice.note}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
