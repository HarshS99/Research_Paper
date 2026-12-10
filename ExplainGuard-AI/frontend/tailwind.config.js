/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#ffffff',
          900: '#fff7ed',
          850: '#ffedd5',
          800: '#fed7aa',
          700: '#fdba74',
        },
        accent: {
          blue: '#ea580c',
          violet: '#f97316',
          cyan: '#fb923c',
          emerald: '#16a34a',
          rose: '#dc2626',
          amber: '#d97706',
        }
      }
    },
  },
  plugins: [],
}
