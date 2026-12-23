// The two versions of the app. Both work on the same data, so an account can change at any time.
//   simple:   rent, rooms and tenants on two pages; buildings and contracts are handled behind them
//   advanced: every page
// The number of units suggests a version, and a medium account gets a few more pages in the simple one.
export const MODES = ['simple', 'advanced']
export const SIZES = { small: 5, medium: 20, large: Infinity } // most units in each

export const sizeFor = units => Object.keys(SIZES).find(size => units <= SIZES[size])
export const suggestedMode = size => (size === 'large' ? 'advanced' : 'simple')
export const isWorkspace = w => MODES.includes(w?.mode) && w.size in SIZES

export const simplePages = size => ['/', '/rooms', ...(size === 'small' ? [] : ['/utilities', '/reports']), '/settings']

// Where the simple version shows what an advanced page shows; null when the page is part of it.
// Old links and notifications still point at the advanced pages.
export function simplePath(pathname, size) {
  if ([...simplePages(size), '/admin'].includes(pathname)) return null
  return ['/tenants', '/contracts', '/apartments', '/buildings'].includes(pathname) ? '/rooms' : '/'
}
