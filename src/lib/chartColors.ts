// Same palette as tailwind.config.js. Colour is never the only signal: values are also printed in text.
export const COLORS = { navy: '#1e3a6b', light: '#3b5b92', good: '#15803d', warn: '#b45309', crit: '#b91c1c', grid: '#cfe2ff' }
export const SERIES = ['#1e3a6b', '#15803d', '#b45309', '#7c3aed', '#0e7490', '#b91c1c', '#4d7c0f', '#be185d', '#475569']
export const bandColor = (pct: number) => (pct < 40 ? COLORS.crit : pct < 60 ? COLORS.warn : COLORS.good)
