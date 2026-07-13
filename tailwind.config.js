/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ecr: {
          // Charcoal — E panel of the ECR tri-panel logo
          navy: '#3D4542',
          'navy-light': '#4E5856',
          'navy-dark': '#2C3230',
          // ECR red — primary accent
          gold: '#C82228',
          'gold-light': '#D83E44',
          'gold-dark': '#A01C22',
          // Warm off-white backgrounds
          cream: '#F4F2EF',
          'cream-dark': '#E8E4DF',
          // Neutral grays
          stone: '#757E7A',
          'stone-light': '#9EA9A5',
          // Slate — C panel gray-green accent
          slate: '#8A9E97',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        serif: ['Georgia', 'Cambria', 'serif'],
      },
    },
  },
  plugins: [],
};
