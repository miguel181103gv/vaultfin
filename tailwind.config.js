/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        control: '10px',
        card: '16px',
      },
      colors: {
        stage: {
          sidebar: '#0F1115',
          sidebarElevated: '#181C23',
          lime: '#C6F432',
          limeHover: '#B7E820',
          limeInk: '#111606',
          canvasLight: '#F6F5F2',
          subtleLight: '#EEEDE8',
          canvasDark: '#0B0D11',
          surfaceDark: '#14171E',
          elevatedDark: '#1D212B',
        },
      },
    },
  },
  plugins: [],
}
