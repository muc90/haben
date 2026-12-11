// Portiert aus apps/web/src/components/Segmented.tsx (Haben)
/** Knöpfe nebeneinander, von denen einer gedrückt ist, etwa der Kanal einer Anfrage */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  describedBy,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  /** null: noch nichts gewählt, kein Knopf gedrückt */
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label} aria-describedby={describedBy}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="btn btn-sm"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
