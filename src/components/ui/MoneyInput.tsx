import { groupThousands } from '../../utils/numbers';
import { TextField } from './TextField';

interface Props {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder?: string;
  error?: string | null;
  hint?: string;
}

/** Digits only, shown with dot thousands separators. Emits a whole number or null when empty. */
export function MoneyInput({ label, value, onChange, placeholder, error, hint }: Props) {
  return (
    <TextField
      label={label}
      value={value === null ? '' : groupThousands(String(value))}
      placeholder={placeholder}
      keyboardType="number-pad"
      error={error}
      hint={hint}
      onChangeText={(text) => {
        const digits = text.replace(/\D/g, '');
        onChange(digits === '' ? null : Number(digits));
      }}
    />
  );
}
