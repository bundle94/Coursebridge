/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Low-glare neutral base
        canvas: '#F6F7F5',
        surface: '#FFFFFF',
        sunken: '#EEF0ED',
        line: '#E2E6E0',
        ink: {
          DEFAULT: '#14272E',
          muted: '#5A6B72',
          faint: '#8A999F',
        },
        // Calm primary - deep teal
        teal: {
          50: '#F0FAF8',
          100: '#D7F0EB',
          200: '#AFE0D8',
          300: '#7FCABF',
          400: '#4FAEA2',
          500: '#2E9286',
          600: '#0F766E',
          700: '#0C5F59',
          800: '#0A4B47',
          900: '#083B38',
        },
        // Warm accent - amber
        amber: {
          50: '#FDF6EC',
          100: '#FAE8CE',
          200: '#F4D09D',
          300: '#EDB468',
          400: '#E59B3E',
          500: '#D4822A',
          600: '#B36720',
          700: '#8E501B',
          800: '#6B3C16',
          900: '#4D2B10',
        },
        // Dark "stage" surface used by the call rooms
        stage: {
          900: '#0B1418',
          800: '#10212A',
          700: '#17303B',
          600: '#1F414F',
        },
      },
      fontFamily: {
        sans: ['Poppins', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Bricolage Grotesque"', 'Poppins', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
        '3xl': '1.5rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(20, 39, 46, 0.04), 0 8px 24px -12px rgba(20, 39, 46, 0.12)',
        lift: '0 2px 4px rgba(20, 39, 46, 0.05), 0 18px 40px -18px rgba(20, 39, 46, 0.22)',
        inset: 'inset 0 1px 0 rgba(255,255,255,0.6)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        'pulse-ring': {
          '0%': { transform: 'scale(0.9)', opacity: '0.7' },
          '100%': { transform: 'scale(1.6)', opacity: '0' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.4s cubic-bezier(0.22, 1, 0.36, 1) both',
        'pulse-ring': 'pulse-ring 1.6s ease-out infinite',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}
