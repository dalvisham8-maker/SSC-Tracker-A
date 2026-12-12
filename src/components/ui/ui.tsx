import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Button({ loading, children, className = '', variant = 'primary', ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; variant?: 'primary' | 'ghost' }) {
  const base = 'rounded-lg px-4 py-2.5 text-sm font-medium disabled:opacity-60 min-h-[44px]'
  const look = variant === 'primary' ? 'bg-navy-900 text-white hover:bg-navy-700' : 'border border-sky-200 bg-white text-navy-900 hover:bg-sky-100'
  return <button {...p} disabled={p.disabled || loading} className={`${base} ${look} ${className}`}>{loading ? 'Please wait…' : children}</button>
}

export function Field({ label, id, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; id: string }) {
  return (
    <label htmlFor={id} className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input id={id} {...p} className="w-full rounded-lg border border-sky-200 bg-white px-3 py-2.5 min-h-[44px] focus:outline-none focus:ring-2 focus:ring-navy-500" />
    </label>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-sky-200 bg-white p-4 shadow-sm ${className}`}>{children}</section>
}

export function Notice({ kind, children }: { kind: 'error' | 'success' | 'info'; children: ReactNode }) {
  const cls = kind === 'error' ? 'bg-red-50 text-crit border-red-200'
    : kind === 'success' ? 'bg-green-50 text-good border-green-200' : 'bg-sky-100 text-navy-700 border-sky-200'
  return <p role={kind === 'error' ? 'alert' : 'status'} className={`rounded-lg border p-3 text-sm ${cls}`}>{children}</p>
}
