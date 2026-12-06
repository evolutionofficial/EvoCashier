import { TextField } from './TextField';

interface Props {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string | null;
  hint?: string;
}

/** Decimal quantity input. Keeps the typed text; parse it with parseQty when saving. */
export function QtyInput({ label, value, onChangeText, placeholder, error, hint }: Props) {
  return (
    <TextField
      label={label}
      value={value}
      placeholder={placeholder}
      keyboardType="decimal-pad"
      error={error}
      hint={hint}
      onChangeText={(text) => onChangeText(text.replace(/[^\d.,]/g, ''))}
    />
  );
}
