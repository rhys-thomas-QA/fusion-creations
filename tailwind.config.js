module.exports = {
  content: ['./public/**/*.html', './public/js/**/*.js'],
  theme: {
    extend: {
      colors: {
        page: '#f0eeea',
        surface: '#ffffff',
        card: '#ffffff',
        border: '#d0ccc4',
        accent: '#1f1d1a',
        'accent-hover': '#4a453e',
        'text-primary': '#1f1d1a',
        'text-muted': '#5c574f',
        'text-subtle': '#5c574f',
        night: '#050404',
        paper: '#f4efe8',
        orange: '#e8502a',
        navy: '#254a72',
        purple: '#7f3fae',
      },
      fontFamily: {
        sans: ['"Schibsted Grotesk"', 'system-ui', 'sans-serif'],
      },
    },
  },
};
