import type { ReactNode } from 'react'

const base = 'w-full rounded-lg border border-sky-200 bg-white px-3 min-h-[44px] focus:outline-none focus:ring-2 focus:ring-navy-500'

export function Select({ label, value, onChange, children, disabled }:
  { label: string; value: string; onChange: (v: string) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <select className={base} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>{children}</select>
    </label>
  )
}

export function TextArea({ label, value, onChange, rows = 3, max = 2000 }:
  { label: string; value: string; onChange: (v: string) => void; rows?: number; max?: number }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <textarea className={`${base} py-2`} rows={rows} maxLength={max} value={value} onChange={e => onChange(e.target.value)} />
    </label>
  )
}
