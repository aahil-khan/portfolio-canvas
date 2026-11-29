import localFont from 'next/font/local'

/**
 * Caveat 500, the Lab's handwriting, for the two doors outside the Lab that borrow its dates:
 * `/`'s From the Lab band and the canvas's Lab window (the approved PR 3 mockup: "the one thing
 * borrowed from the Lab is the handwritten dates"). The same small Latin subset the Lab preloads,
 * here not preloaded: both doors sit below the first screen, and `swap` with the size-adjusted
 * fallback below keeps a date at its size while the file arrives.
 */
export const handFont = localFont({
  src: '../app/lab/fonts/caveat-500-latin.woff2',
  weight: '500',
  style: 'normal',
  variable: '--font-door-hand',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  fallback: ['system-ui', 'sans-serif'],
})
