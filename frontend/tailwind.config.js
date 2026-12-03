/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            fontFamily: {
                'display': ['Outfit', 'sans-serif'],
                'sans': ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
            },
            colors: {
                ink: {
                    DEFAULT: '#1B1F27',
                    strong: '#14181D',
                    muted: '#4B5563',
                    subtle: '#697180',
                    faint: '#9AA2B1',
                },
                line: {
                    DEFAULT: '#E3E6EB',
                    strong: '#D5D9E0',
                },
                accent: {
                    DEFAULT: '#3B54D6',
                    hover: '#2E42B4',
                    soft: '#EAEDFB',
                },
                surface: {
                    DEFAULT: '#FFFFFF',
                    sunken: '#FBFBFC',
                    muted: '#F6F7F9',
                },
                primary: {
                    50: '#f8fafc',
                    100: '#e8eef7',
                    200: '#d0d8e6',
                    300: '#a8b1c9',
                    400: '#6f7a90',
                    500: '#1B1F27',
                    600: '#14181D',
                    700: '#0F1217',
                    800: '#0A0D11',
                    900: '#05070A',
                },
            },
            borderRadius: {
                DEFAULT: '4px',
            },
            boxShadow: {
                panel: '0 1px 2px rgba(20, 24, 29, 0.04)',
                raised: '0 8px 24px -6px rgba(20, 24, 29, 0.14), 0 2px 6px rgba(20, 24, 29, 0.06)',
                overlay: '0 24px 48px -12px rgba(20, 24, 29, 0.24)',
            },
            fontSize: {
                '2xs': ['11px', '16px'],
            },
        },
    },
    plugins: [],
}
