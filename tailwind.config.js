/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 900: '#0f1f3d', 700: '#1e3a6b', 500: '#3b5b92' },
        sky: { 50: '#f3f8ff', 100: '#e6f0ff', 200: '#cfe2ff' },
        good: '#15803d',
        warn: '#b45309',
        crit: '#b91c1c',
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
}
