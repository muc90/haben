// Uhrzeit-Feld im 24-Stunden-Format (statt `<input type="time">`, das je nach Browsersprache „01:05 PM“ zeigt). Man tippt
// „8“, „830“, „8:30“ oder „8,30“; beim Verlassen steht die Zeit als „08:30“ da (mit `schritt` gerundet). Am Handy die
// Zifferntastatur mit Komma.
import type { InputHTMLAttributes } from "react";
import { uhrzeitLesen, uhrzeitText } from "../lib/uhrzeit.ts";

type Rest = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">;

export function UhrzeitFeld({ value, onChange, schritt = 1, ...rest }: Rest & { value: string; onChange: (text: string) => void; schritt?: number }) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      placeholder="08:00"
      maxLength={8}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        const m = uhrzeitLesen(value, schritt);
        if (m !== null) onChange(uhrzeitText(m));
        rest.onBlur?.(e);
      }}
    />
  );
}
