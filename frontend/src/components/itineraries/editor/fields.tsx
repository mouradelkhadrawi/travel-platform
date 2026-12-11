'use client';

import { FieldError } from '@/components/ui';
import type { City } from '@/lib/types';

/** Small labelled inputs reused by the editor forms. */
export function Field({ label, error, children, width }: { label: string; error?: string; children: React.ReactNode; width?: number }) {
  return (
    <div className="field" style={width ? { width } : undefined}>
      <label>{label}</label>
      {children}
      <FieldError error={error} />
    </div>
  );
}

export function CitySelect({ cities, name, defaultValue, error }: { cities: City[]; name: string; defaultValue?: string; error?: string }) {
  return (
    <select name={name} defaultValue={defaultValue ?? ''} aria-invalid={!!error} required>
      <option value="" disabled>
        Choose a city
      </option>
      {cities.map((c) => (
        <option key={c.cityId} value={c.cityId}>
          {c.name} ({c.countryCode})
        </option>
      ))}
    </select>
  );
}

export function CurrencySelect({ currencies, name, defaultValue, error }: { currencies: string[]; name: string; defaultValue?: string; error?: string }) {
  const list = defaultValue && !currencies.includes(defaultValue) ? [defaultValue, ...currencies] : currencies;
  return (
    <select name={name} defaultValue={defaultValue} aria-invalid={!!error}>
      {list.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

/** FormData value -> number, or undefined when empty. */
export function num(v: FormDataEntryValue | null) {
  return v === null || v === '' ? undefined : Number(v);
}
export function str(v: FormDataEntryValue | null) {
  return v === null ? undefined : String(v);
}
