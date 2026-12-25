import { Text, Textarea, TextInput } from '@mantine/core';
import { useId, useState, type ReactNode } from 'react';
import { useT } from '../i18n';
import { formatNumber, parseNumber } from '../i18n/format';

interface NumericProps {
  label: string;
  value: number | null;
  onCommit: (v: number) => void;
  onClear?: () => void;
  min?: number;
  max?: number;
  integer?: boolean;
  digits?: number;
  hideLabel?: boolean;
  disabled?: boolean;
  w?: number | string;
}

/** Keeps what was typed until it is a valid number. An invalid entry is shown as an error and never stored. */
export function NumericInput({
  label,
  value,
  onCommit,
  onClear,
  min,
  max,
  integer,
  digits = 6,
  hideLabel,
  disabled,
  w,
}: NumericProps) {
  const { t, language } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const check = (text: string): { value: number } | { error: string } => {
    const v = parseNumber(text);
    if (v === null || (integer && !Number.isInteger(v))) return { error: t('common.numberError') };
    if (min !== undefined && max !== undefined && (v < min || v > max))
      return { error: t('common.rangeError', { min, max }) };
    if (min !== undefined && v < min) return { error: t('common.minError', { min }) };
    return { value: v };
  };
  const clearing = draft !== null && draft.trim() === '' && onClear !== undefined;
  const result = draft === null || clearing ? null : check(draft);
  const commit = () => {
    if (clearing) {
      onClear();
      setDraft(null);
    } else if (result && 'value' in result) {
      if (result.value !== value) onCommit(result.value);
      setDraft(null);
    }
  };
  return (
    <TextInput
      {...(hideLabel ? { 'aria-label': label } : { label })}
      {...(w === undefined ? {} : { w })}
      inputMode="decimal"
      disabled={disabled ?? false}
      value={draft ?? (value === null ? '' : formatNumber(value, language, digits))}
      error={result && 'error' in result ? result.error : null}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

interface TextProps {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  multiline?: boolean;
  hideLabel?: boolean;
  suggestions?: string[];
  type?: 'text' | 'date';
}

/** Stored when the field is left, so that one edit is one undo step. */
export function TextField({
  label,
  value,
  onCommit,
  multiline,
  hideLabel,
  suggestions,
  type = 'text',
}: TextProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const list = useId();
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  const common = {
    ...(hideLabel ? { 'aria-label': label } : { label }),
    value: draft ?? value,
    onBlur: commit,
  };
  if (multiline)
    return (
      <Textarea
        {...common}
        autosize
        minRows={2}
        onChange={(e) => setDraft(e.currentTarget.value)}
      />
    );
  return (
    <>
      <TextInput
        {...common}
        type={type}
        {...(suggestions ? { list } : {})}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      {suggestions ? (
        <datalist id={list}>
          {suggestions.map((s) => (
            <option key={s} value={s} aria-label={s} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <Text c="dimmed" py="md">
      {children}
    </Text>
  );
}
