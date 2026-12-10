import React from 'react';

const ACCENT = {
  blue: 'bg-blue-600 border-blue-600',
  orange: 'bg-orange-500 border-orange-500',
} as const;

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  accent?: keyof typeof ACCENT;
  disabled?: boolean;
  /** Padded, hoverable row used in settings panels. */
  panel?: boolean;
}

/** Styled checkbox. The real input stays focusable (screen-reader-only) so keyboard and assistive tech work. */
const Checkbox: React.FC<CheckboxProps> = ({ checked, onChange, label, description, accent = 'blue', disabled = false, panel = false }) => (
  <label
    className={`flex items-center space-x-3 group transition-opacity ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'} ${
      panel ? 'p-2 rounded hover:bg-slate-700/50 transition-colors' : ''
    }`}
  >
    <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <div
      aria-hidden="true"
      className={`w-5 h-5 rounded border flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 ${
        checked && !disabled ? ACCENT[accent] : 'border-slate-600 group-hover:border-slate-500'
      }`}
    >
      {checked && <span className="text-white text-xs">✓</span>}
    </div>
    <div>
      {description ? (
        <>
          <span className="text-slate-300 text-sm block">{label}</span>
          <span className="text-[10px] text-slate-500">{description}</span>
        </>
      ) : (
        <span className="text-slate-300 select-none">{label}</span>
      )}
    </div>
  </label>
);

export default Checkbox;
