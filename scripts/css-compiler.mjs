import fs from 'node:fs';
import path from 'node:path';

const COLORS = {
  transparent: 'transparent',
  current: 'currentColor',
  black: '#000000',
  white: '#ffffff',
  oled: '#000000',
  iosCard: '#1C1C1E',
  iosCardElevated: '#242426',
  iosInput: '#2C2C2E',
  iosBorder: '#38383A',
  ringMove: '#FA114F',
  ringMoveFill: '#C80A3C',
  ringMoveText: '#FF5C85',
  ringExercise: '#A4FF00',
  ringStand: '#00F5EA',
  iosEmerald: '#30D158',
  iosIndigo: '#BF5AF2',
  iosAmber: '#FF9F0A',
  iosBlue: '#0A84FF',
  'zinc-100': '#f4f4f5',
  'zinc-200': '#e4e4e7',
  'zinc-300': '#d4d4d8',
  'zinc-400': '#a1a1aa',
  'zinc-500': '#71717a',
  'zinc-600': '#52525b',
  'zinc-700': '#3f3f46',
  'zinc-800': '#27272a',
  'zinc-900': '#18181b',
  'red-400': '#f87171',
  'red-500': '#ef4444',
  'pink-500': '#ec4899',
  'pink-600': '#db2777',
  'pink-700': '#be185d',
  'emerald-400': '#34d399',
  'emerald-500': '#10b981',
  'cyan-400': '#22d3ee',
  'cyan-500': '#06b6d4',
  'teal-400': '#2dd4bf',
  'teal-500': '#14b8a6',
  'purple-500': '#a855f7',
  'purple-600': '#9333ea',
  'purple-700': '#7e22ce',
  'amber-400': '#fbbf24',
  'amber-500': '#f59e0b',
  'blue-400': '#60a5fa',
  'blue-500': '#3b82f6'
};

const SPACING = {
  '0': '0px',
  'px': '1px',
  '0.5': '0.125rem',
  '1': '0.25rem',
  '1.5': '0.375rem',
  '2': '0.5rem',
  '2.5': '0.625rem',
  '3': '0.75rem',
  '3.5': '0.875rem',
  '4': '1rem',
  '5': '1.25rem',
  '6': '1.5rem',
  '7': '1.75rem',
  '8': '2rem',
  '9': '2.25rem',
  '10': '2.5rem',
  '11': '2.75rem',
  '12': '3rem',
  '14': '3.5rem',
  '16': '4rem',
  '20': '5rem',
  '24': '6rem',
  '28': '7rem',
  '32': '8rem',
  '36': '9rem',
  '40': '10rem',
  '44': '11rem',
  '48': '12rem',
  '52': '13rem',
  '56': '14rem',
  '60': '15rem',
  '64': '16rem',
  '72': '18rem',
  '80': '20rem',
  '96': '24rem',
  'full': '100%',
  'auto': 'auto',
  'screen': '100vw',
  '1/2': '50%',
  '1/3': '33.333333%',
  '2/3': '66.666667%',
  '1/4': '25%',
  '3/4': '75%'
};

const FONT_SIZES = {
  xs: ['0.75rem', '1rem'],
  sm: ['0.875rem', '1.25rem'],
  base: ['1rem', '1.5rem'],
  lg: ['1.125rem', '1.75rem'],
  xl: ['1.25rem', '1.75rem'],
  '2xl': ['1.5rem', '2rem'],
  '3xl': ['1.875rem', '2.25rem']
};

const FONT_WEIGHTS = {
  normal: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
  black: '900'
};

const RADII = {
  none: '0px',
  sm: '0.125rem',
  DEFAULT: '0.25rem',
  md: '0.375rem',
  lg: '0.5rem',
  xl: '0.75rem',
  '2xl': '1rem',
  '3xl': '1.5rem',
  full: '9999px'
};

const MAX_WIDTHS = {
  xs: '20rem',
  sm: '24rem',
  md: '28rem',
  lg: '32rem',
  xl: '36rem',
  '2xl': '42rem',
  '3xl': '48rem',
  '4xl': '56rem',
  '5xl': '64rem',
  full: '100%',
  none: 'none'
};

const BREAKPOINTS = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px'
};

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function resolveColor(token) {
  if (!token) return null;
  const slashIdx = token.indexOf('/');
  const colorName = slashIdx >= 0 ? token.slice(0, slashIdx) : token;
  const alphaStr = slashIdx >= 0 ? token.slice(slashIdx + 1) : null;

  let base = COLORS[colorName];
  if (!base && colorName.startsWith('[') && colorName.endsWith(']')) {
    base = colorName.slice(1, -1);
  }
  if (!base) return null;
  if (base === 'transparent' || base === 'currentColor') return base;
  if (alphaStr !== null) {
    const pct = parseFloat(alphaStr);
    if (isNaN(pct)) return null;
    const alpha = Math.max(0, Math.min(1, pct / 100));
    const [r, g, b] = hexToRgb(base);
    return `rgb(${r} ${g} ${b} / ${alpha})`;
  }
  return base;
}

function resolveSize(token, isHeight = false) {
  if (token === 'screen') return isHeight ? '100dvh' : '100vw';
  if (token === 'dvh') return '100dvh';
  if (token === 'svh') return '100svh';
  if (SPACING[token] !== undefined) return SPACING[token];
  if (token && token.startsWith('[') && token.endsWith(']')) {
    return token.slice(1, -1).replace(/_/g, ' ');
  }
  return null;
}

function escapeSelector(cls) {
  return cls.replace(/([^a-zA-Z0-9_-])/g, '\\$1');
}

function compileUtilityDeclaration(rawBase) {
  let neg = false;
  let u = rawBase;
  if (u.startsWith('-')) {
    neg = true;
    u = u.slice(1);
  }
  const signed = (val) => (neg ? (val.startsWith('-') ? val.slice(1) : `-${val}`) : val);

  // Exact static utilities
  const exact = {
    block: 'display: block;',
    'inline-block': 'display: inline-block;',
    inline: 'display: inline;',
    flex: 'display: flex;',
    'inline-flex': 'display: inline-flex;',
    'inset-x-0': 'left: 0px; right: 0px;',
    grid: 'display: grid;',
    hidden: 'display: none;',
    static: 'position: static;',
    fixed: 'position: fixed;',
    absolute: 'position: absolute;',
    relative: 'position: relative;',
    sticky: 'position: sticky;',
    'flex-1': 'flex: 1 1 0%;',
    'flex-auto': 'flex: 1 1 auto;',
    'flex-none': 'flex: none;',
    'flex-row': 'flex-direction: row;',
    'flex-col': 'flex-direction: column;',
    'flex-wrap': 'flex-wrap: wrap;',
    'flex-nowrap': 'flex-wrap: nowrap;',
    'shrink-0': 'flex-shrink: 0;',
    shrink: 'flex-shrink: 1;',
    grow: 'flex-grow: 1;',
    'grow-0': 'flex-grow: 0;',
    'items-start': 'align-items: flex-start;',
    'items-center': 'align-items: center;',
    'items-end': 'align-items: flex-end;',
    'items-baseline': 'align-items: baseline;',
    'items-stretch': 'align-items: stretch;',
    'justify-start': 'justify-content: flex-start;',
    'justify-center': 'justify-content: center;',
    'justify-end': 'justify-content: flex-end;',
    'justify-between': 'justify-content: space-between;',
    'justify-around': 'justify-content: space-around;',
    'text-left': 'text-align: left;',
    'text-center': 'text-align: center;',
    'text-right': 'text-align: right;',
    uppercase: 'text-transform: uppercase;',
    lowercase: 'text-transform: lowercase;',
    capitalize: 'text-transform: capitalize;',
    underline: 'text-decoration-line: underline;',
    'no-underline': 'text-decoration-line: none;',
    truncate: 'overflow: hidden; text-overflow: ellipsis; white-space: nowrap;',
    'whitespace-nowrap': 'white-space: nowrap;',
    'font-sans': 'font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", system-ui, sans-serif;',
    'font-mono': 'font-family: "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace;',
    'tracking-tight': 'letter-spacing: -0.025em;',
    'tracking-normal': 'letter-spacing: 0em;',
    'tracking-wide': 'letter-spacing: 0.025em;',
    'tracking-wider': 'letter-spacing: 0.05em;',
    'tracking-widest': 'letter-spacing: 0.1em;',
    'leading-none': 'line-height: 1;',
    'leading-tight': 'line-height: 1.25;',
    'leading-snug': 'line-height: 1.375;',
    'leading-normal': 'line-height: 1.5;',
    'leading-relaxed': 'line-height: 1.625;',
    'overflow-hidden': 'overflow: hidden;',
    'overflow-visible': 'overflow: visible;',
    'overflow-auto': 'overflow: auto;',
    'overflow-x-auto': 'overflow-x: auto;',
    'overflow-y-auto': 'overflow-y: auto;',
    'pointer-events-none': 'pointer-events: none;',
    'pointer-events-auto': 'pointer-events: auto;',
    'select-none': 'user-select: none; -webkit-user-select: none;',
    'cursor-pointer': 'cursor: pointer;',
    'cursor-ew-resize': 'cursor: ew-resize;',
    'touch-pan-y': 'touch-action: pan-y;',
    'touch-none': 'touch-action: none;',
    'aspect-square': 'aspect-ratio: 1 / 1;',
    'appearance-none': 'appearance: none; -webkit-appearance: none;',
    'outline-none': 'outline: 2px solid transparent; outline-offset: 2px;',
    'antialiased': '-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;',
    'tabular-nums': 'font-variant-numeric: tabular-nums;',
    'sr-only': 'position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border-width: 0;',
    'backdrop-blur-sm': 'backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);',
    'backdrop-blur-md': 'backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);',
    'backdrop-blur-lg': 'backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);',
    'backdrop-blur-xl': 'backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px);',
    border: 'border-width: 1px;',
    'border-0': 'border-width: 0px;',
    'border-2': 'border-width: 2px;',
    'border-t': 'border-top-width: 1px;',
    'border-b': 'border-bottom-width: 1px;',
    'border-l': 'border-left-width: 1px;',
    'border-r': 'border-right-width: 1px;',
    'border-x': 'border-left-width: 1px; border-right-width: 1px;',
    'border-y': 'border-top-width: 1px; border-bottom-width: 1px;',
    'bg-gradient-to-r': 'background-image: linear-gradient(to right, var(--tw-gradient-stops));',
    'bg-gradient-to-l': 'background-image: linear-gradient(to left, var(--tw-gradient-stops));',
    'bg-gradient-to-t': 'background-image: linear-gradient(to top, var(--tw-gradient-stops));',
    'bg-gradient-to-b': 'background-image: linear-gradient(to bottom, var(--tw-gradient-stops));',
    'bg-gradient-to-tr': 'background-image: linear-gradient(to top right, var(--tw-gradient-stops));',
    'bg-gradient-to-br': 'background-image: linear-gradient(to bottom right, var(--tw-gradient-stops));',
    'shadow-sm': '--tw-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05); box-shadow: var(--tw-shadow);',
    'shadow-md': '--tw-shadow: 0 4px 6px -1px var(--tw-shadow-color, rgb(0 0 0 / 0.25)), 0 2px 4px -2px var(--tw-shadow-color, rgb(0 0 0 / 0.2)); box-shadow: var(--tw-shadow);',
    'shadow-lg': '--tw-shadow: 0 10px 15px -3px var(--tw-shadow-color, rgb(0 0 0 / 0.3)), 0 4px 6px -4px var(--tw-shadow-color, rgb(0 0 0 / 0.25)); box-shadow: var(--tw-shadow);',
    'shadow-xl': '--tw-shadow: 0 20px 25px -5px var(--tw-shadow-color, rgb(0 0 0 / 0.35)), 0 8px 10px -6px var(--tw-shadow-color, rgb(0 0 0 / 0.25)); box-shadow: var(--tw-shadow);',
    'shadow-2xl': '--tw-shadow: 0 25px 50px -12px var(--tw-shadow-color, rgb(0 0 0 / 0.55)); box-shadow: var(--tw-shadow);',
    'shadow-none': 'box-shadow: none;',
    transform: 'transform: translate3d(var(--tw-translate-x, 0), var(--tw-translate-y, 0), 0) rotate(var(--tw-rotate, 0)) scaleX(var(--tw-scale-x, 1)) scaleY(var(--tw-scale-y, 1));',
    'transition-colors': 'transition-property: color, background-color, border-color, fill, stroke; transition-timing-function: ease; transition-duration: 150ms;',
    'transition-opacity': 'transition-property: opacity; transition-timing-function: ease; transition-duration: 150ms;',
    'transition-transform': 'transition-property: transform; transition-timing-function: var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)); transition-duration: 140ms;',
    'transition-ui': 'transition-property: transform, background-color, border-color, color, opacity; transition-timing-function: var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)); transition-duration: 150ms;',
    'animate-pulse': 'animation: pl40-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;',
    'animate-spin': 'animation: pl40-spin 1s linear infinite;'
  };
  if (!neg && exact[u]) return { decl: exact[u] };

  // Duration
  if (u.startsWith('duration-')) {
    const ms = u.slice('duration-'.length);
    if (/^\d+$/.test(ms)) return { decl: `transition-duration: ${ms}ms;` };
  }

  // Opacity
  if (u.startsWith('opacity-')) {
    const val = u.slice('opacity-'.length);
    if (/^\d+$/.test(val)) return { decl: `opacity: ${Number(val) / 100};` };
  }

  // Z-index
  if (u.startsWith('z-')) {
    const val = u.slice(2);
    if (/^\d+$/.test(val) || val === 'auto') return { decl: `z-index: ${val};` };
  }

  // Grid columns & col-span
  if (u.startsWith('grid-cols-')) {
    const n = u.slice('grid-cols-'.length);
    if (/^\d+$/.test(n)) return { decl: `grid-template-columns: repeat(${n}, minmax(0, 1fr));` };
  }
  if (u.startsWith('col-span-')) {
    const n = u.slice('col-span-'.length);
    if (n === 'full') return { decl: 'grid-column: 1 / -1;' };
    if (/^\d+$/.test(n)) return { decl: `grid-column: span ${n} / span ${n};` };
  }

  // Gap
  if (u.startsWith('gap-')) {
    const v = resolveSize(u.slice(4));
    if (v) return { decl: `gap: ${v};` };
  }

  // Space-y / Space-x (child combinator)
  if (u.startsWith('space-y-')) {
    const v = resolveSize(u.slice(8));
    if (v) return { suffix: ' > :not([hidden]) ~ :not([hidden])', decl: `margin-top: ${v};` };
  }
  if (u.startsWith('space-x-')) {
    const v = resolveSize(u.slice(8));
    if (v) return { suffix: ' > :not([hidden]) ~ :not([hidden])', decl: `margin-left: ${v};` };
  }

  // Padding & Margin
  const pmMatch = u.match(/^(p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml)-(.+)$/);
  if (pmMatch) {
    const [, prop, rawVal] = pmMatch;
    const v = resolveSize(rawVal);
    if (v) {
      const sv = signed(v);
      const map = {
        p: `padding: ${sv};`,
        px: `padding-left: ${sv}; padding-right: ${sv};`,
        py: `padding-top: ${sv}; padding-bottom: ${sv};`,
        pt: `padding-top: ${sv};`,
        pr: `padding-right: ${sv};`,
        pb: `padding-bottom: ${sv};`,
        pl: `padding-left: ${sv};`,
        m: `margin: ${sv};`,
        mx: `margin-left: ${sv}; margin-right: ${sv};`,
        my: `margin-top: ${sv}; margin-bottom: ${sv};`,
        mt: `margin-top: ${sv};`,
        mr: `margin-right: ${sv};`,
        mb: `margin-bottom: ${sv};`,
        ml: `margin-left: ${sv};`
      };
      return { decl: map[prop] };
    }
  }

  // Width / Height / Min / Max
  const dimMatch = u.match(/^(w|h|min-w|max-w|min-h|max-h)-(.+)$/);
  if (dimMatch) {
    const [, prop, rawVal] = dimMatch;
    if (prop === 'max-w' && MAX_WIDTHS[rawVal]) {
      return { decl: `max-width: ${MAX_WIDTHS[rawVal]};` };
    }
    const isH = prop.endsWith('h');
    const v = resolveSize(rawVal, isH);
    if (v) {
      const cssProp = {
        w: 'width',
        h: 'height',
        'min-w': 'min-width',
        'max-w': 'max-width',
        'min-h': 'min-height',
        'max-h': 'max-height'
      }[prop];
      return { decl: `${cssProp}: ${v};` };
    }
  }

  // Inset / Top / Right / Bottom / Left
  const posMatch = u.match(/^(inset|top|right|bottom|left)-(.+)$/);
  if (posMatch) {
    const [, prop, rawVal] = posMatch;
    const v = resolveSize(rawVal);
    if (v) {
      const sv = signed(v);
      if (prop === 'inset') return { decl: `inset: ${sv};` };
      return { decl: `${prop}: ${sv};` };
    }
  }

  // Translate / Scale / Rotate
  if (u.startsWith('translate-x-')) {
    const v = resolveSize(u.slice('translate-x-'.length));
    if (v) return { decl: `--tw-translate-x: ${signed(v)}; transform: translate3d(var(--tw-translate-x, 0), var(--tw-translate-y, 0), 0) rotate(var(--tw-rotate, 0)) scaleX(var(--tw-scale-x, 1)) scaleY(var(--tw-scale-y, 1));` };
  }
  if (u.startsWith('translate-y-')) {
    const v = resolveSize(u.slice('translate-y-'.length));
    if (v) return { decl: `--tw-translate-y: ${signed(v)}; transform: translate3d(var(--tw-translate-x, 0), var(--tw-translate-y, 0), 0) rotate(var(--tw-rotate, 0)) scaleX(var(--tw-scale-x, 1)) scaleY(var(--tw-scale-y, 1));` };
  }
  if (u.startsWith('scale-')) {
    const raw = u.slice('scale-'.length);
    /** @type {string | null} */
    let val = null;
    if (raw.startsWith('[') && raw.endsWith(']')) val = raw.slice(1, -1);
    else if (/^\d+$/.test(raw)) val = String(Number(raw) / 100);
    if (val) return { decl: `--tw-scale-x: ${val}; --tw-scale-y: ${val}; transform: translate3d(var(--tw-translate-x, 0), var(--tw-translate-y, 0), 0) rotate(var(--tw-rotate, 0)) scaleX(var(--tw-scale-x, 1)) scaleY(var(--tw-scale-y, 1));` };
  }

  // Border radius
  if (u === 'rounded') return { decl: `border-radius: ${RADII.DEFAULT};` };
  if (u.startsWith('rounded-')) {
    const rest = u.slice('rounded-'.length);
    if (RADII[rest]) return { decl: `border-radius: ${RADII[rest]};` };
    if (rest.startsWith('[') && rest.endsWith(']')) {
      return { decl: `border-radius: ${rest.slice(1, -1)};` };
    }
    const sideMatch = rest.match(/^(t|b|l|r)-(.+)$/);
    if (sideMatch && RADII[sideMatch[2]]) {
      const r = RADII[sideMatch[2]];
      const sideMap = {
        t: `border-top-left-radius: ${r}; border-top-right-radius: ${r};`,
        b: `border-bottom-left-radius: ${r}; border-bottom-right-radius: ${r};`,
        l: `border-top-left-radius: ${r}; border-bottom-left-radius: ${r};`,
        r: `border-top-right-radius: ${r}; border-bottom-right-radius: ${r};`
      };
      return { decl: sideMap[sideMatch[1]] };
    }
  }

  // Font weight
  if (u.startsWith('font-')) {
    const w = FONT_WEIGHTS[u.slice(5)];
    if (w) return { decl: `font-weight: ${w};` };
  }

  // Text size or Text color
  if (u.startsWith('text-')) {
    const rest = u.slice(5);
    if (FONT_SIZES[rest]) {
      const [sz, lh] = FONT_SIZES[rest];
      return { decl: `font-size: ${sz}; line-height: ${lh};` };
    }
    if (rest.startsWith('[') && rest.endsWith(']')) {
      const inner = rest.slice(1, -1);
      if (/^\d|rem|px|em|clamp/.test(inner)) {
        return { decl: `font-size: ${inner};` };
      }
    }
    const c = resolveColor(rest);
    if (c) return { decl: `color: ${c};` };
  }

  // Background color
  if (u.startsWith('bg-')) {
    const c = resolveColor(u.slice(3));
    if (c) return { decl: `background-color: ${c};` };
  }

  // Border color
  if (u.startsWith('border-')) {
    const c = resolveColor(u.slice(7));
    if (c) return { decl: `border-color: ${c};` };
  }

  // Gradient stops
  if (u.startsWith('from-')) {
    const c = resolveColor(u.slice(5));
    if (c) return { decl: `--tw-gradient-from: ${c}; --tw-gradient-to: rgb(0 0 0 / 0); --tw-gradient-stops: var(--tw-gradient-from), var(--tw-gradient-to);` };
  }
  if (u.startsWith('via-')) {
    const c = resolveColor(u.slice(4));
    if (c) return { decl: `--tw-gradient-to: rgb(0 0 0 / 0); --tw-gradient-stops: var(--tw-gradient-from), ${c}, var(--tw-gradient-to);` };
  }
  if (u.startsWith('to-')) {
    const c = resolveColor(u.slice(3));
    if (c) return { decl: `--tw-gradient-to: ${c};` };
  }

  // Shadow color
  if (u.startsWith('shadow-')) {
    const c = resolveColor(u.slice(7));
    if (c) return { decl: `--tw-shadow-color: ${c};` };
  }

  // SVG stroke width
  if (u.startsWith('stroke-[')) {
    const inner = u.slice(8, -1);
    if (inner) return { decl: `stroke-width: ${inner};` };
  }

  return null;
}

function extractUsedClasses(srcDir) {
  const classes = new Set();
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (full.endsWith('.html') || full.endsWith('.js')) {
        const text = fs.readFileSync(full, 'utf8');
        // Extract from class="..." and className = '...' / `...` and string literals inside ternary/maps
        const attrMatches = [
          ...text.matchAll(/\bclass="([^"]+)"/g),
          ...text.matchAll(/\bclass='([^']+)'/g),
          ...text.matchAll(/\bclassName\s*=\s*['"`]([^'"`]+)['"`]/g),
          ...text.matchAll(/classList\.(?:add|remove|toggle|contains)\(([^)]+)\)/g),
          ...text.matchAll(/\b(?:emerald|amber|red|blue|base|last|suggested)\s*:\s*'([^']+)'/g),
          ...text.matchAll(/\?\s*'([^']+)'\s*:\s*'([^']+)'/g)
        ];
        for (const m of attrMatches) {
          for (let g = 1; g < m.length; g++) {
            const raw = m[g];
            if (!raw) continue;
            // Remove template expressions ${...} before splitting, and also parse string literals inside them
            const cleaned = raw.replace(/\$\{[^}]+\}/g, ' ');
            for (const tok of cleaned.split(/[\s,'"`]+/)) {
              if (tok && /^[a-zA-Z0-9_:./\[\]-]+$/.test(tok)) {
                classes.add(tok);
              }
            }
            // Also scan quoted strings inside ${...}
            for (const expr of raw.matchAll(/\$\{([^}]+)\}/g)) {
              for (const q of expr[1].matchAll(/['"]([^'"]+)['"]/g)) {
                for (const tok of q[1].split(/\s+/)) {
                  if (tok && /^[a-zA-Z0-9_:./\[\]-]+$/.test(tok)) {
                    classes.add(tok);
                  }
                }
              }
            }
          }
        }
      }
    }
  }
  walk(srcDir);
  return [...classes].sort();
}

const PREFLIGHT_CSS = `/* PulseLift 40 Zero-CDN Preflight & Compiled Utilities */
*, ::before, ::after {
  box-sizing: border-box;
  border-width: 0;
  border-style: solid;
  border-color: #38383A;
}
html {
  line-height: 1.5;
  -webkit-text-size-adjust: 100%;
  tab-size: 4;
}
body {
  margin: 0;
  line-height: inherit;
}
h1, h2, h3, h4, h5, h6 {
  font-size: inherit;
  font-weight: inherit;
  margin: 0;
}
p, figure, blockquote, dl, dd {
  margin: 0;
}
ol, ul, menu {
  list-style: none;
  margin: 0;
  padding: 0;
}
button, input, optgroup, select, textarea {
  font-family: inherit;
  font-feature-settings: inherit;
  font-variation-settings: inherit;
  font-size: 100%;
  font-weight: inherit;
  line-height: inherit;
  color: inherit;
  margin: 0;
  padding: 0;
}
button, select {
  text-transform: none;
}
button, [type="button"], [type="reset"], [type="submit"] {
  -webkit-appearance: button;
  background-color: transparent;
  background-image: none;
  cursor: pointer;
}
textarea {
  resize: vertical;
}
img, svg, video, canvas {
  display: block;
  vertical-align: middle;
}
[hidden] {
  display: none;
}
@keyframes pl40-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
@keyframes pl40-spin {
  to { transform: rotate(360deg); }
}`;

const ALIAS_SINGLE = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ALIAS_PREFIXES = 'uvwxyz';
const ALIAS_BASE62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Generates deterministic short utility aliases (52 1-char a..Z, then 372 2-char u0..zZ, then y00+).
 * @param {number} idx
 * @returns {string}
 */
function formatUtilityAlias(idx) {
  if (idx < ALIAS_SINGLE.length) {
    return ALIAS_SINGLE[idx];
  }
  const twoIdx = idx - ALIAS_SINGLE.length;
  const pIdx = Math.floor(twoIdx / 62);
  const cIdx = twoIdx % 62;
  if (pIdx < ALIAS_PREFIXES.length) {
    return ALIAS_PREFIXES[pIdx] + ALIAS_BASE62[cIdx];
  }
  return 'y' + String(twoIdx - ALIAS_PREFIXES.length * 62);
}

/**
 * Scans srcDir for class="..." / className="..." token frequencies, JS-referenced classes,
 * and tokens used outside static class attributes.
 * @param {string} srcDir
 * @returns {{ freq: Map<string, number>, preserved: Set<string>, usedOutsideStatic: Set<string> }}
 */
function collectStaticClassStats(srcDir) {
  /** @type {Map<string, number>} */
  const freq = new Map();
  /** @type {Set<string>} */
  const preserved = new Set([
    'hidden', 'block', 'flex', 'grid', 'inline', 'relative', 'absolute', 'fixed', 'sticky',
    'sm:hidden', 'md:hidden', 'lg:hidden', 'sm:block', 'md:block', 'lg:block',
    'sm:flex', 'md:flex', 'lg:flex', 'sm:grid', 'md:grid', 'lg:grid'
  ]);
  /** @type {Set<string>} */
  const usedOutsideStatic = new Set();

  /** @param {string} body */
  const countTokens = (body) => {
    const segs = body.split(/\$\{[^}]*\}/g);
    for (const seg of segs) {
      for (const tok of seg.split(/\s+/)) {
        if (tok && /^[a-zA-Z0-9_:./\[\]-]+$/.test(tok)) {
          freq.set(tok, (freq.get(tok) || 0) + 1);
        }
      }
    }
  };

  /** @param {string} dir */
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (full.endsWith('.html') || full.endsWith('.js')) {
        const text = fs.readFileSync(full, 'utf8');
        for (const m of text.matchAll(/\bclass="([^"]+)"/g)) countTokens(m[1]);
        for (const m of text.matchAll(/\bclassName\s*=\s*'([^']+)'/g)) countTokens(m[1]);
        for (const m of text.matchAll(/\bclassName\s*=\s*`([^`]+)`/g)) countTokens(m[1]);
        for (const m of text.matchAll(/\b(?:card|title|badge|cls)\s*:\s*'([^']{8,})'/g)) {
          if (/^[a-zA-Z0-9_:./\[\]-]+(?:\s+[a-zA-Z0-9_:./\[\]-]+)*$/.test(m[1])) countTokens(m[1]);
        }
        for (const m of text.matchAll(/[?:]\s*'([^']{8,})'/g)) {
          if (/^[a-zA-Z0-9_:./\[\]-]+(?:\s+[a-zA-Z0-9_:./\[\]-]+)*$/.test(m[1]) && /\b(?:bg-|text-|px-|py-|rounded-|border-|h-11|w-11|font-mono)/.test(m[1])) countTokens(m[1]);
        }
        if (full.endsWith('.js')) {
          for (const m of text.matchAll(/querySelector(?:All)?\(['"`]([^'"`]+)['"`]\)/g)) {
            for (const c of m[1].matchAll(/\.([a-zA-Z0-9_-]+)/g)) preserved.add(c[1]);
          }
          for (const m of text.matchAll(/classList\.(?:add|remove|toggle|contains)\(([^)]+)\)/g)) {
            for (const c of m[1].matchAll(/['"`]([^'"`]+)['"`]/g)) preserved.add(c[1]);
          }
          // Strip regions that applyUtilityAliases rewrites; anything remaining in JS needs original selector kept
          const stripped = text
            .replace(/\bclass="([^"]+)"/g, '')
            .replace(/\bclassName\s*=\s*'([^']+)'/g, '')
            .replace(/\bclassName\s*=\s*`([^`]+)`/g, '')
            .replace(/\b(?:card|title|badge|cls)\s*:\s*'([^']{8,})'/g, (f, b) => (/^[a-zA-Z0-9_:./\[\]-]+(?:\s+[a-zA-Z0-9_:./\[\]-]+)*$/.test(b) ? '' : f))
            .replace(/[?:]\s*'([^']{8,})'/g, (f, b) => (/^[a-zA-Z0-9_:./\[\]-]+(?:\s+[a-zA-Z0-9_:./\[\]-]+)*$/.test(b) && /\b(?:bg-|text-|px-|py-|rounded-|border-|h-11|w-11|font-mono)/.test(b) ? '' : f));
          for (const m of stripped.matchAll(/['"`]([^'"`]+)['"`]/g)) {
            for (const tok of m[1].split(/\s+/)) {
              if (tok && /^[a-zA-Z0-9_:./\[\]-]+$/.test(tok)) usedOutsideStatic.add(tok);
            }
          }
        }
      }
    }
  }

  walk(srcDir);
  return { freq, preserved, usedOutsideStatic };
}

/**
 * Replaces utility tokens with deterministic short aliases inside class="...", className='...',
 * and style-map string entries (never touching ${...} interpolations).
 * @param {string} text
 * @param {Map<string, string>} aliasMap
 * @returns {string}
 */
export function applyUtilityAliases(text, aliasMap) {
  if (!aliasMap || aliasMap.size === 0) return text;
  /** @param {string} body */
  const rewriteBody = (body) => {
    const parts = body.split(/(\$\{[^}]*\})/g);
    let changed = false;
    const mapped = parts.map((/** @type {string} */ seg, /** @type {number} */ idx) => {
      if (idx % 2 === 1) return seg;
      return seg.replace(/[a-zA-Z0-9_:./\[\]-]+/g, (/** @type {string} */ tok) => {
        const al = aliasMap.get(tok);
        if (al) {
          changed = true;
          return al;
        }
        return tok;
      });
    });
    return { changed, out: mapped.join('') };
  };

  let res = String(text || '').replace(/\bclass="([^"]+)"/g, (full, body) => {
    const r = rewriteBody(body);
    return r.changed ? `class="${r.out}"` : full;
  });
  res = res.replace(/\bclassName='([^']+)'/g, (full, body) => {
    const r = rewriteBody(body);
    return r.changed ? `className='${r.out}'` : full;
  });
  res = res.replace(/\bclassName=`([^`]+)`/g, (full, body) => {
    const r = rewriteBody(body);
    return r.changed ? `className=\`${r.out}\`` : full;
  });
  res = res.replace(/\b(card|title|badge|cls):'([^']{8,})'/g, (full, key, body) => {
    if (!/^[a-zA-Z0-9_:./\[\]-]+(?:\s+[a-zA-Z0-9_:./\[\]-]+)*$/.test(body)) return full;
    if (!/\b(?:bg-|text-|p-|px-|py-|rounded-|border-|flex|grid)/.test(body)) return full;
    const r = rewriteBody(body);
    return r.changed ? `${key}:'${r.out}'` : full;
  });
  res = res.replace(/([?:])'([^']{8,})'/g, (full, op, body) => {
    if (!/^[a-zA-Z0-9_:./\[\]-]+(?:\s+[a-zA-Z0-9_:./\[\]-]+)*$/.test(body)) return full;
    if (!/\b(?:bg-|text-|px-|py-|rounded-|border-|h-11|w-11|font-mono)/.test(body)) return full;
    const r = rewriteBody(body);
    return r.changed ? `${op}'${r.out}'` : full;
  });
  return res;
}

/**
 * @param {string} srcDir
 * @param {{ enableAliases?: boolean }} [options]
 */
export function compileUtilitiesCSS(srcDir, options = {}) {
  const enableAliases = Boolean(options && options.enableAliases);
  const tokens = extractUsedClasses(srcDir);
  /** @type {Record<string, string[]>} */
  const buckets = {
    base: [],
    baseHidden: [],
    hover: [],
    focus: [],
    active: [],
    selection: [],
    sm: [],
    md: [],
    lg: [],
    xl: []
  };
  const unknown = [];
  const customClasses = new Set([
    'dark',
    'preset-btn',
    'ring-circle',
    'ios-glass',
    'dynamic-island-glass',
    'pb-safe',
    'toast-safe',
    'dialog-modal',
    'chart-hit-target',
    'chart-scrubber-line',
    'chart-active-dot',
    'chart-surface',
    'chart-tooltip',
    'heatmap-cell',
    'bento-card',
    'defer-below-fold',
    'machine-pill-strip',
    'modal-scroll-body',
    'pr-glow-pulse',
    'pr-record-row',
    'readiness-sheet'
  ]);

  /** @type {Array<{ fullToken: string, compiled: { decl: string, suffix?: string }, bp: string | null, state: string | null }>} */
  const entries = [];

  for (const fullToken of tokens) {
    if (customClasses.has(fullToken)) continue;
    const parts = fullToken.split(':');
    const baseUtility = parts.pop();
    const variants = parts;

    const compiled = compileUtilityDeclaration(baseUtility);
    if (!compiled) {
      // Ignore obvious non-CSS words accidentally captured from JS strings
      if (/^(?:bg-|text-|border-|p-|px-|py-|pt-|pb-|pl-|pr-|m-|mx-|my-|mt-|mb-|ml-|mr-|w-|h-|min-|max-|flex-|grid-|gap-|space-|rounded-|shadow-|font-|tracking-|leading-|hover:|focus:|active:|sm:|md:|lg:|xl:|transition-|duration-|scale-|translate-|opacity-|z-|inset-|top-|bottom-|left-|right-)/.test(fullToken)) {
        unknown.push(fullToken);
      }
      continue;
    }

    let bp = null;
    let state = null;
    for (const v of variants) {
      if (BREAKPOINTS[v]) bp = v;
      else if (v === 'hover' || v === 'focus' || v === 'active' || v === 'selection') state = v;
    }
    entries.push({ fullToken, compiled, bp, state });
  }

  /** @type {Map<string, string>} */
  const aliasMap = new Map();
  /** @type {Set<string>} */
  let usedOutsideStatic = new Set();
  if (enableAliases) {
    const stats = collectStaticClassStats(srcDir);
    const freq = stats.freq;
    const preserved = stats.preserved;
    usedOutsideStatic = stats.usedOutsideStatic;
    const candidates = entries
      .map(e => ({ tok: e.fullToken, count: freq.get(e.fullToken) || 0 }))
      .filter(c => !preserved.has(c.tok) && ((c.count >= 2 && c.tok.length >= 4) || (c.count === 1 && c.tok.length >= 6 && !usedOutsideStatic.has(c.tok))))
      .sort((a, b) => (b.count * (b.tok.length - 2)) - (a.count * (a.tok.length - 2)));

    let aliasIdx = 0;
    for (const c of candidates) {
      const al = formatUtilityAlias(aliasIdx);
      const keepOrig = usedOutsideStatic.has(c.tok);
      const grossSave = c.count * (c.tok.length - al.length);
      const cssCost = keepOrig ? (al.length + 3) : -(c.tok.length - al.length);
      if (grossSave > cssCost) {
        aliasMap.set(c.tok, al);
        aliasIdx += 1;
      }
    }
  }

  for (const { fullToken, compiled, bp, state } of entries) {
    const suffix = compiled.suffix || '';
    const origSel = '.' + escapeSelector(fullToken) + suffix;
    const al = aliasMap.get(fullToken);
    const keepOrig = !al || usedOutsideStatic.has(fullToken);
    const buildSel = (/** @type {string} */ pseudo) => {
      if (!al) return `${origSel}${pseudo}`;
      return keepOrig ? `.${al}${suffix}${pseudo},${origSel}${pseudo}` : `.${al}${suffix}${pseudo}`;
    };
    const decl = compiled.decl.replace(/:\s+/g, ':').replace(/,\s+/g, ',');

    let rule = '';
    if (state === 'hover') {
      const hoverInner = `${buildSel(':hover')}{${decl}}`;
      rule = bp ? `@media (hover: hover) and (pointer: fine){${hoverInner}}` : hoverInner;
    } else if (state === 'focus') {
      rule = `${buildSel(':focus')}{${decl}}`;
    } else if (state === 'active') {
      rule = `${buildSel(':active')}{${decl}}`;
    } else if (state === 'selection') {
      rule = `${buildSel('::selection')}{${decl}}`;
    } else {
      rule = `${buildSel('')}{${decl}}`;
    }

    if (bp) {
      buckets[bp].push(rule);
    } else if (state) {
      buckets[state].push(rule);
    } else if (fullToken === 'hidden') {
      buckets.baseHidden = buckets.baseHidden || [];
      buckets.baseHidden.push(rule);
    } else {
      buckets.base.push(rule);
    }
  }

  const out = [PREFLIGHT_CSS];
  if (buckets.base.length) out.push(buckets.base.join('\n'));
  if (buckets.baseHidden && buckets.baseHidden.length) out.push(buckets.baseHidden.join('\n'));
  if (buckets.hover.length) {
    out.push(`@media (hover: hover) and (pointer: fine) {\n${buckets.hover.join('\n')}\n}`);
  }
  if (buckets.focus.length) out.push(buckets.focus.join('\n'));
  if (buckets.active.length) out.push(buckets.active.join('\n'));
  if (buckets.selection.length) out.push(buckets.selection.join('\n'));
  for (const bp of ['sm', 'md', 'lg', 'xl']) {
    if (buckets[bp].length) {
      out.push(`@media (min-width: ${BREAKPOINTS[bp]}) {\n${buckets[bp].map(r => '  ' + r).join('\n')}\n}`);
    }
  }

  return {
    css: out.join('\n'),
    classCount: tokens.length,
    aliasCount: aliasMap.size,
    aliasMap,
    unknown
  };
}
