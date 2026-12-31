/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#EAEDEB',
        pine: '#0B3D24',
        forest: '#14532D',
        emeraldbrand: '#10A857',
        sage: '#4B8B6B',
        mint: '#34D399',
        line: '#E2E7E4',
        navy: '#0B3D24',
        slateaccent: '#14532D',
        urgency: {
          DEFAULT: '#D97706',
          light: '#F59E0B',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 4px 24px -8px rgba(11, 61, 36, 0.08)',
        header: '0 2px 16px -6px rgba(11, 61, 36, 0.06)',
      },
    },
  },
  plugins: [],
};
