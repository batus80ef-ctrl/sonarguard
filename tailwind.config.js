/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        iosBg: '#F2F2F7',
        iosCard: '#FFFFFF',
        iosDarkBg: '#000000',
        iosDarkCard: '#1C1C1E',
        iosBlue: '#007AFF',
        iosGreen: '#34C759',
        iosIndigo: '#5856D6',
        iosOrange: '#FF9500',
        iosRed: '#FF3B30',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
        mono: ['"SF Mono"', '"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        ios: '0 4px 24px rgba(0, 0, 0, 0.04)',
        'ios-dark': '0 4px 24px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};
