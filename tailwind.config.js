// Colours that change in dark mode are CSS variables defined in src/index.css,
// so the usual classes (bg-white, text-slate-900, bg-blue-50 ...) work in both themes.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`
const families = ['blue', 'amber', 'emerald', 'red', 'purple', 'indigo']
const shades = (steps) =>
  Object.fromEntries(families.map((f) => [f, Object.fromEntries(steps.map((s) => [s, token(`${f}-${s}`)]))]))

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        slate: Object.fromEntries(
          [50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((s) => [s, token(`slate-${s}`)])
        ),
        // Always white: see-through highlights on dark panels (bg-white follows the theme)
        glass: '#ffffff',
        // Always dark, in both themes: sidebar, video stage, overlays
        ink: { 300: '#a9b8cf', 400: '#7e91ad', 700: '#1e3050', 800: '#142139', 900: '#0c1729', 950: '#07101f' },
      },
      backgroundColor: { ...shades([50, 100, 200]), white: token('surface') },
      textColor: shades([600, 700, 800]),
      borderColor: shades([100, 200]),
    },
  },
}
