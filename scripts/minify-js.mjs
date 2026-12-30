/**
 * Zero-dependency, lexer-safe JavaScript & HTML compactor for PulseLift 40.
 *
 * Strips comments (including JSDoc blocks), leading/trailing indentation,
 * redundant horizontal whitespace, and empty lines while preserving:
 * - String literals ('...', "...")
 * - Template literals (`...${...}...`, including arbitrary nesting)
 * - Regular expression literals (/.../[flags], including [...] character classes)
 * - ASI (Automatic Semicolon Insertion) newlines
 */

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return', 'case', 'throw', 'typeof', 'void', 'delete',
  'in', 'instanceof', 'new', 'of', 'await', 'yield', 'else', 'do'
]);

const CONTROL_PAREN_KEYWORDS = new Set(['if', 'while', 'for', 'with']);

const JS_RESERVED = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import',
  'in', 'instanceof', 'let', 'new', 'null', 'return', 'static', 'super', 'switch', 'this', 'throw',
  'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'arguments', 'eval', 'undefined', 'NaN', 'Infinity'
]);

const MANGLE_ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** @param {number} idx */
function makeShortName(idx) {
  if (idx < MANGLE_ALPHA.length) return MANGLE_ALPHA[idx];
  const n = idx - MANGLE_ALPHA.length;
  const a = MANGLE_ALPHA[Math.floor(n / 62) % MANGLE_ALPHA.length];
  const b = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'[n % 62];
  return `_${a}${b}`;
}

/**
 * Lexer-exact, scope-safe local variable/parameter mangler for top-level functions.
 * Never renames top-level globals, property accesses, object keys, shorthand props, or destructured bindings.
 * @param {Array<{ kind: string, text: string }>} tokens
 */
function mangleTopLevelFunctionLocals(tokens) {
  const n = tokens.length;
  /** @param {number} idx */
  const prevSig = (idx) => {
    for (let k = idx - 1; k >= 0; k--) {
      if (tokens[k].kind !== 'ws') return k;
    }
    return -1;
  };
  /** @param {number} idx */
  const nextSig = (idx) => {
    for (let k = idx + 1; k < n; k++) {
      if (tokens[k].kind !== 'ws') return k;
    }
    return -1;
  };

  // Track top-level function declarations: function name(params) { body }
  let depth = 0;
  for (let i = 0; i < n; i++) {
    const tk = tokens[i];
    if (tk.kind === 'punc' && tk.text === '{') { depth++; continue; }
    if (tk.kind === 'punc' && tk.text === '}') { depth = Math.max(0, depth - 1); continue; }
    if (depth !== 0 || tk.kind !== 'id' || tk.text !== 'function') continue;

    const nameIdx = nextSig(i);
    if (nameIdx < 0 || tokens[nameIdx].kind !== 'id') continue;
    const openParen = nextSig(nameIdx);
    if (openParen < 0 || tokens[openParen].text !== '(') continue;

    // Find matching ')' for params
    let pDepth = 0, closeParen = -1;
    for (let k = openParen; k < n; k++) {
      if (tokens[k].kind === 'punc' && tokens[k].text === '(') pDepth++;
      else if (tokens[k].kind === 'punc' && tokens[k].text === ')') {
        pDepth--;
        if (pDepth === 0) { closeParen = k; break; }
      }
    }
    if (closeParen < 0) continue;
    const openBody = nextSig(closeParen);
    if (openBody < 0 || tokens[openBody].text !== '{') continue;

    // Find matching '}' for body (accounting for template expressions)
    let bDepth = 0, closeBody = -1;
    for (let k = openBody; k < n; k++) {
      if (tokens[k].kind === 'punc' && tokens[k].text === '{') bDepth++;
      else if (tokens[k].kind === 'punc' && tokens[k].text === '}') {
        bDepth--;
        if (bDepth === 0) { closeBody = k; break; }
      } else if (tokens[k].kind === 'tpl_open') {
        bDepth++;
      } else if (tokens[k].kind === 'tpl_close') {
        bDepth--;
      }
    }
    if (closeBody < 0) continue;

    // Analyze tokens[openParen .. closeBody]
    /** @type {Set<string>} */
    const allIds = new Set();
    /** @type {Map<string, number>} */
    const declCount = new Map();
    /** @type {Set<string>} */
    const disqualified = new Set();
    let hasEvalOrWith = false;

    for (let k = openParen; k <= closeBody; k++) {
      const t = tokens[k];
      if (t.kind === 'id') {
        allIds.add(t.text);
        if (t.text === 'eval' || t.text === 'with') hasEvalOrWith = true;
      }
    }
    if (hasEvalOrWith) { i = closeBody; continue; }

    // 1. Collect simple parameter declarations at param depth 1
    let pd = 0, bd = 0, sd = 0;
    for (let k = openParen + 1; k < closeParen; k++) {
      const t = tokens[k];
      if (t.kind === 'punc') {
        if (t.text === '(') pd++;
        else if (t.text === ')') pd--;
        else if (t.text === '{') bd++;
        else if (t.text === '}') bd--;
        else if (t.text === '[') sd++;
        else if (t.text === ']') sd--;
        continue;
      }
      if (t.kind === 'id' && !JS_RESERVED.has(t.text)) {
        if (pd === 0 && bd === 0 && sd === 0) {
          const p = prevSig(k);
          const pt = p >= 0 ? tokens[p].text : '';
          if (pt === '(' || pt === ',' || pt === '...') {
            declCount.set(t.text, (declCount.get(t.text) || 0) + 1);
          }
        } else if (bd > 0 || sd > 0) {
          disqualified.add(t.text);
        }
      }
    }

    // 2. Scan body for local declarations, nested bindings, and disqualifiers
    /** @type {Array<'block' | 'obj'>} */
    const braceStack = ['block'];
    /** @type {Array<string>} */
    const parenStack = [];
    for (let k = openBody + 1; k < closeBody; k++) {
      const t = tokens[k];
      if (t.kind === 'tpl_open') { braceStack.push('block'); continue; }
      if (t.kind === 'tpl_close') { braceStack.pop(); continue; }
      if (t.kind === 'punc' && t.text === '(') {
        const p = prevSig(k);
        const pTxt = p >= 0 ? tokens[p].text : '';
        parenStack.push(pTxt === 'catch' ? 'catch' : (pTxt === 'for' ? 'for' : 'expr'));
        continue;
      }
      if (t.kind === 'punc' && t.text === ')') { parenStack.pop(); continue; }
      if (t.kind === 'punc' && t.text === '{') {
        const p = prevSig(k);
        const pt = p >= 0 ? tokens[p].text : '';
        const isBlock = pt === ')' || pt === 'else' || pt === 'do' || pt === 'try' || pt === 'finally' || pt === '=>' || pt === ';' || pt === '{' || pt === '}';
        braceStack.push(isBlock ? 'block' : 'obj');
        continue;
      }
      if (t.kind === 'punc' && t.text === '}') { braceStack.pop(); continue; }

      if (t.kind !== 'id') continue;

      const pIdx = prevSig(k);
      const nIdx = nextSig(k);
      const pTxt = pIdx >= 0 ? tokens[pIdx].text : '';
      const nTxt = nIdx >= 0 ? tokens[nIdx].text : '';

      // Declaration: const / let / var <id> (simple, non-destructured)
      if ((pTxt === 'const' || pTxt === 'let' || pTxt === 'var') && !JS_RESERVED.has(t.text)) {
        if (nTxt === '=' || nTxt === ';' || nTxt === ',' || nTxt === 'of' || nTxt === 'in') {
          declCount.set(t.text, (declCount.get(t.text) || 0) + 1);
          // Handle comma-separated simple declarations: let a = 0, b = 1;
          if (nTxt === '=' || nTxt === ',') {
            let scan = k + 1, sPd = 0, sBd = 0, sSd = 0;
            while (scan < closeBody) {
              const st = tokens[scan];
              if (st.kind === 'punc') {
                if (st.text === '(') sPd++; else if (st.text === ')') sPd--;
                else if (st.text === '{') sBd++; else if (st.text === '}') sBd--;
                else if (st.text === '[') sSd++; else if (st.text === ']') sSd--;
                else if (sPd === 0 && sBd === 0 && sSd === 0 && st.text === ';') break;
                else if (sPd === 0 && sBd === 0 && sSd === 0 && st.text === ',') {
                  const nx = nextSig(scan);
                  if (nx >= 0 && tokens[nx].kind === 'id' && !JS_RESERVED.has(tokens[nx].text)) {
                    declCount.set(tokens[nx].text, (declCount.get(tokens[nx].text) || 0) + 1);
                  } else if (nx >= 0 && (tokens[nx].text === '{' || tokens[nx].text === '[')) {
                    break;
                  }
                }
              } else if (st.kind === 'ws' && st.text === '\n' && sPd === 0 && sBd === 0 && sSd === 0) {
                const pr = prevSig(scan);
                const prT = pr >= 0 ? tokens[pr].text : '';
                if (prT !== ',' && prT !== '=' && prT !== '+' && prT !== '-' && prT !== '?' && prT !== ':') break;
              }
              scan++;
            }
          }
        }
        continue;
      }

      // Disqualify any binding in destructuring, catch, inner function/arrow params
      if (pTxt === 'function' || pTxt === 'class') {
        disqualified.add(t.text);
      }
      if (parenStack.length > 0 && parenStack[parenStack.length - 1] === 'catch') {
        disqualified.add(t.text);
      }
      if (nTxt === '=>') {
        disqualified.add(t.text);
      }
      // Arrow params `(a, b) =>`: if preceded by ( or , and we later hit `)=>`, disqualify
      if (pTxt === '(' || pTxt === ',' || pTxt === '...') {
        if (nTxt === ',' || nTxt === ')') {
          let look = k + 1, lpd = 1;
          while (look < closeBody && lpd > 0) {
            if (tokens[look].text === '(') lpd++;
            else if (tokens[look].text === ')') lpd--;
            look++;
          }
          const afterP = look <= closeBody ? nextSig(look - 1) : -1;
          if (afterP >= 0 && tokens[afterP].text === '=>') {
            disqualified.add(t.text);
          }
        }
      }
      // Object literal shorthand `{ foo }` or `{ a, foo }` or destructuring `{ foo } = ...`
      const curBrace = braceStack[braceStack.length - 1];
      if (curBrace === 'obj') {
        if ((pTxt === '{' || pTxt === ',') && (nTxt === ',' || nTxt === '}' || nTxt === '=')) {
          disqualified.add(t.text);
        }
      }
      // Destructuring `const { a, b } =` or `[a, b] =`
      if (pTxt === '[' || (pTxt === '{' && (prevSig(pIdx) >= 0 && ['const', 'let', 'var'].includes(tokens[prevSig(pIdx)].text)))) {
        disqualified.add(t.text);
      }
    }

    // 3. Build frequency map of safe renameable reference positions
    /** @type {Map<string, Array<number>>} */
    const refIndices = new Map();
    /** @type {Array<'block' | 'obj'>} */
    const bStack2 = ['block'];
    for (let k = openParen; k <= closeBody; k++) {
      const t = tokens[k];
      if (k > openBody) {
        if (t.kind === 'tpl_open') { bStack2.push('block'); continue; }
        if (t.kind === 'tpl_close') { bStack2.pop(); continue; }
        if (t.kind === 'punc' && t.text === '{') {
          const p = prevSig(k);
          const pt = p >= 0 ? tokens[p].text : '';
          const isBlock = pt === ')' || pt === 'else' || pt === 'do' || pt === 'try' || pt === 'finally' || pt === '=>' || pt === ';' || pt === '{' || pt === '}';
          bStack2.push(isBlock ? 'block' : 'obj');
          continue;
        }
        if (t.kind === 'punc' && t.text === '}') { bStack2.pop(); continue; }
      }
      if (t.kind !== 'id') continue;
      if (t.text.length <= 2 || declCount.get(t.text) !== 1 || disqualified.has(t.text) || JS_RESERVED.has(t.text)) continue;

      const pIdx = prevSig(k);
      const nIdx = nextSig(k);
      const pTxt = pIdx >= 0 ? tokens[pIdx].text : '';
      const nTxt = nIdx >= 0 ? tokens[nIdx].text : '';

      // Never rename property access `.prop` or `?.prop`
      if (pTxt === '.' || pTxt === '?.') continue;
      // Never rename object literal key `{ prop: val }` or labeled statement
      if (nTxt === ':' && bStack2[bStack2.length - 1] === 'obj' && (pTxt === '{' || pTxt === ',')) continue;

      let arr = refIndices.get(t.text);
      if (!arr) { arr = []; refIndices.set(t.text, arr); }
      arr.push(k);
    }

    // 4. Assign shortest non-colliding names to highest-savings locals
    const candidates = [...refIndices.entries()]
      .filter(([, idxs]) => idxs.length >= 2)
      .sort((a, b) => (b[1].length * (b[0].length - 1)) - (a[1].length * (a[0].length - 1)));

    let genIdx = 0;
    for (const [origName, idxs] of candidates) {
      let shortName = '';
      while (true) {
        const cand = makeShortName(genIdx++);
        if (!allIds.has(cand) && !JS_RESERVED.has(cand)) {
          shortName = cand;
          allIds.add(cand);
          break;
        }
      }
      if (shortName.length >= origName.length) continue;
      for (const idx of idxs) {
        tokens[idx].text = shortName;
      }
    }

    i = closeBody;
  }
}

/**
 * @param {string} ch
 */
function isIdentStart(ch) {
  return /[A-Za-z_$]/.test(ch);
}

/**
 * @param {string} ch
 */
function isIdentPart(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

/**
 * Internal JS lexer that compacts whitespace/comments and returns the token stream.
 * @param {string} source
 * @returns {Array<{ kind: string, text: string }>}
 */
function lexCompactJavaScript(source) {
  const src = String(source || '').replace(/\r\n/g, '\n');
  const len = src.length;
  /** @type {Array<{ kind: string, text: string }>} */
  const out = [];
  /** @type {Array<number>} */
  const templateBraceStack = [];
  /** @type {Array<boolean>} */
  const templateIsHtmlStack = [];
  /** @type {Array<boolean>} */
  const parenIsControlStack = [];

  let i = 0;
  let expectRegex = true;
  let lastWord = '';
  let lastSignificantChar = '';
  let pendingSpace = false;
  let pendingNewline = false;

  /**
   * @param {string} text
   * @param {boolean} nextExpectRegex
   * @param {string} nextWord
   * @param {string} nextChar
   * @param {string} [kind='op']
   */
  const emitToken = (text, nextExpectRegex, nextWord, nextChar, kind = 'op') => {
    if (out.length > 0) {
      if (text === '}' && out[out.length - 1].text === ';') {
        const beforeSemi = out.length >= 2 ? out[out.length - 2].text : '';
        const prevCh = beforeSemi ? beforeSemi[beforeSemi.length - 1] : '';
        if (beforeSemi && prevCh !== ')' && prevCh !== ';' && prevCh !== ':' && beforeSemi !== 'else' && beforeSemi !== 'do') {
          out.pop();
        }
      }
      if (pendingNewline) {
        const keepLineStart = (text === 'function' || text === 'async') && lastSignificantChar !== ';' && lastSignificantChar !== '{';
        const isRestrictedKw = lastWord === 'return' || lastWord === 'throw' || lastWord === 'break' || lastWord === 'continue' || lastWord === 'yield';
        const noAsiBefore = !isRestrictedKw && (
          text === ')' || text === ']' || text === '}' || text === ',' || text === ';' ||
          text === '?' || text === ':' || text === '?.' || text === '&&' ||
          text === '||' || text === '??' || text === '.' ||
          text === 'else' || text === 'catch' || text === 'finally' ||
          (text === '{' && lastSignificantChar === ')')
        );
        if (keepLineStart || (!';{,[(=:|&<>*%?'.includes(lastSignificantChar) && !noAsiBefore)) {
          out.push({ kind: 'ws', text: '\n' });
        }
      } else if (pendingSpace) {
        const prevChunk = out[out.length - 1].text;
        const prevEnd = prevChunk ? prevChunk[prevChunk.length - 1] : '';
        const curStart = text[0] || '';
        const needsSpace =
          (isIdentPart(prevEnd) && isIdentPart(curStart)) ||
          (prevEnd === '+' && curStart === '+') ||
          (prevEnd === '-' && curStart === '-') ||
          (prevEnd === '/' && curStart === '/');
        if (needsSpace) out.push({ kind: 'ws', text: ' ' });
      }
    }
    pendingSpace = false;
    pendingNewline = false;
    out.push({ kind, text });
    expectRegex = nextExpectRegex;
    lastWord = nextWord;
    lastSignificantChar = nextChar;
  };

  /**
   * Compact pure indentation around HTML/SVG tags inside template literal chunks
   * without touching plain text, TSV/CSV strings, or attribute whitespace.
   * @param {string} chunk
   * @param {boolean} forceHtmlContext
   * @returns {string}
   */
  const compactHtmlTemplateChunk = (chunk, forceHtmlContext = false) => {
    const isHtml = forceHtmlContext || /<\/?[a-z]/i.test(chunk);
    if (!chunk.includes('\n') || !isHtml) return chunk;
    return chunk
      .replace(/>\n[ \t]*</g, '><')
      .replace(/\n[ \t]*(?=<\/?[a-z])/gi, '')
      .replace(/>\n[ \t]*/g, '>')
      .replace(/\n[ \t]*/g, ' ')
      .replace(/[ \t]{2,}/g, ' ');
  };

  /**
   * Consume from current index `i` (immediately after `` ` `` or closing `}` of `${...}`)
   * up to the matching `` ` `` or next `${`.
   * @param {string} prefix
   * @param {boolean} inheritedHtml
   */
  const consumeTemplateChunk = (prefix, inheritedHtml = false) => {
    let buf = prefix;
    while (i < len) {
      const ch = src[i];
      if (ch === '\\' && i + 1 < len) {
        buf += ch + src[i + 1];
        i += 2;
        continue;
      }
      if (ch === '`') {
        buf += '`';
        i += 1;
        const isHtml = inheritedHtml || /<\/?[a-z]/i.test(buf);
        return { text: compactHtmlTemplateChunk(buf, isHtml), openedExpr: false, isHtml };
      }
      if (ch === '$' && i + 1 < len && src[i + 1] === '{') {
        buf += '${';
        i += 2;
        const isHtml = inheritedHtml || /<\/?[a-z]/i.test(buf);
        return { text: compactHtmlTemplateChunk(buf, isHtml), openedExpr: true, isHtml };
      }
      buf += ch;
      i += 1;
    }
    const isHtml = inheritedHtml || /<\/?[a-z]/i.test(buf);
    return { text: compactHtmlTemplateChunk(buf, isHtml), openedExpr: false, isHtml };
  };

  while (i < len) {
    const ch = src[i];
    const next = i + 1 < len ? src[i + 1] : '';

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      pendingSpace = true;
      i += 1;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      pendingNewline = true;
      i += 1;
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && src[i] !== '\n') i += 1;
      pendingNewline = true;
      continue;
    }

    // Block comment (including JSDoc)
    if (ch === '/' && next === '*') {
      i += 2;
      let sawNewline = false;
      while (i < len) {
        if (src[i] === '\n') sawNewline = true;
        if (src[i] === '*' && i + 1 < len && src[i + 1] === '/') {
          i += 2;
          break;
        }
        i += 1;
      }
      if (sawNewline) pendingNewline = true;
      else pendingSpace = true;
      continue;
    }

    // String literal
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let buf = ch;
      i += 1;
      while (i < len) {
        const c = src[i];
        if (c === '\\' && i + 1 < len) {
          buf += c + src[i + 1];
          i += 2;
          continue;
        }
        buf += c;
        i += 1;
        if (c === quote) break;
      }
      emitToken(buf, false, '', quote, 'str');
      continue;
    }

    // Template literal start
    if (ch === '`') {
      i += 1;
      const chunk = consumeTemplateChunk('`', false);
      if (chunk.openedExpr) {
        templateBraceStack.push(0);
        templateIsHtmlStack.push(chunk.isHtml);
        emitToken(chunk.text, true, '', '{', 'tpl_open');
      } else {
        emitToken(chunk.text, false, '', '`', 'str');
      }
      continue;
    }

    // Regex literal vs division operator
    if (ch === '/' && expectRegex) {
      let buf = '/';
      i += 1;
      let inCharClass = false;
      while (i < len) {
        const c = src[i];
        if (c === '\\' && i + 1 < len) {
          buf += c + src[i + 1];
          i += 2;
          continue;
        }
        if (c === '[') inCharClass = true;
        else if (c === ']') inCharClass = false;
        buf += c;
        i += 1;
        if (c === '/' && !inCharClass) break;
      }
      while (i < len && /[a-z]/i.test(src[i])) {
        buf += src[i];
        i += 1;
      }
      emitToken(buf, false, '', '/', 'regex');
      continue;
    }

    // Identifier / Keyword
    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < len && isIdentPart(src[end])) end += 1;
      const word = src.slice(i, end);
      i = end;
      const canPrecedeRegex = REGEX_PRECEDING_KEYWORDS.has(word);
      emitToken(word, canPrecedeRegex, word, word[word.length - 1], 'id');
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(next))) {
      let end = i + 1;
      while (end < len && /[0-9A-Za-z._]/.test(src[end])) {
        if ((src[end] === 'e' || src[end] === 'E') && (src[end + 1] === '+' || src[end + 1] === '-')) {
          end += 2;
          continue;
        }
        end += 1;
      }
      const num = src.slice(i, end);
      i = end;
      emitToken(num, false, '', num[num.length - 1], 'num');
      continue;
    }

    // Braces inside template `${ ... }`
    if (ch === '{') {
      if (templateBraceStack.length > 0) {
        templateBraceStack[templateBraceStack.length - 1] += 1;
      }
      i += 1;
      emitToken('{', true, '', '{', 'punc');
      continue;
    }
    if (ch === '}') {
      if (templateBraceStack.length > 0) {
        const depth = templateBraceStack[templateBraceStack.length - 1];
        if (depth === 0) {
          templateBraceStack.pop();
          const wasHtml = Boolean(templateIsHtmlStack.pop());
          i += 1;
          const chunk = consumeTemplateChunk('}', wasHtml);
          if (chunk.openedExpr) {
            templateBraceStack.push(0);
            templateIsHtmlStack.push(chunk.isHtml);
            emitToken(chunk.text, true, '', '{', 'tpl_mid');
          } else {
            emitToken(chunk.text, false, '', '`', 'tpl_close');
          }
          continue;
        }
        templateBraceStack[templateBraceStack.length - 1] = depth - 1;
      }
      i += 1;
      emitToken('}', true, '', '}', 'punc');
      continue;
    }

    // Parentheses tracking for `if (...) /regex/`
    if (ch === '(') {
      parenIsControlStack.push(CONTROL_PAREN_KEYWORDS.has(lastWord));
      i += 1;
      emitToken('(', true, '', '(', 'punc');
      continue;
    }
    if (ch === ')') {
      const wasControl = parenIsControlStack.length > 0 ? Boolean(parenIsControlStack.pop()) : false;
      i += 1;
      emitToken(')', wasControl, '', ')', 'punc');
      continue;
    }

    // Multi-char operators
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (three === '===' || three === '!==' || three === '>>>' || three === '**=' || three === '<<=' || three === '>>=' || three === '&&=' || three === '||=' || three === '??=' || three === '...') {
      i += 3;
      emitToken(three, true, '', three[2], 'op');
      continue;
    }
    if (two === '++' || two === '--') {
      const isPostfix = !expectRegex && lastSignificantChar !== '' && !pendingNewline;
      i += 2;
      emitToken(two, !isPostfix, '', two[1], 'op');
      continue;
    }
    if (two === '=>' || two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||' || two === '??' || two === '+=' || two === '-=' || two === '*=' || two === '/=' || two === '%=' || two === '&=' || two === '|=' || two === '^=' || two === '<<' || two === '>>' || two === '**' || two === '?.') {
      i += 2;
      emitToken(two, two !== '?.', '', two[1], 'op');
      continue;
    }

    // Single-char punctuation
    i += 1;
    const nextExpectsRegex = ch !== ']' && ch !== '.';
    emitToken(ch, nextExpectsRegex, '', ch, 'punc');
  }

  return out;
}

/**
 * Lexer-safe JavaScript compactor (zero runtime/build dependencies).
 * @param {string} source
 * @returns {string}
 */
export function compactJavaScript(source) {
  const out = lexCompactJavaScript(source);
  mangleTopLevelFunctionLocals(out);
  return out.map(t => t.text).join('').trim();
}

const BUNDLE_FN_PREFIXES = '_abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BUNDLE_FN_BASE62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** @param {number} idx */
function makeBundleShortFnName(idx) {
  if (idx < BUNDLE_FN_BASE62.length) return '_' + BUNDLE_FN_BASE62[idx];
  const n = idx - BUNDLE_FN_BASE62.length;
  const p = BUNDLE_FN_PREFIXES[Math.floor(n / 62) % BUNDLE_FN_PREFIXES.length];
  const c = BUNDLE_FN_BASE62[n % 62];
  return `_${p}${c}`;
}

/**
 * Whole-bundle, lexer-exact internal top-level function mangler.
 * Preserves public/E2E/window-accessed symbols, property accesses, object keys/shorthands,
 * and any symbol shadowed by local declarations or parameters.
 * @param {string} bundledSource
 * @param {Iterable<string>} [reservedNames]
 * @returns {{ code: string, renamedCount: number }}
 */
export function mangleBundleInternalFunctions(bundledSource, reservedNames = []) {
  const tokens = lexCompactJavaScript(bundledSource);
  const n = tokens.length;
  /** @param {number} idx */
  const prevSig = (idx) => {
    for (let k = idx - 1; k >= 0; k--) {
      if (tokens[k].kind !== 'ws') return k;
    }
    return -1;
  };
  /** @param {number} idx */
  const nextSig = (idx) => {
    for (let k = idx + 1; k < n; k++) {
      if (tokens[k].kind !== 'ws') return k;
    }
    return -1;
  };

  /** @type {Set<string>} */
  const allIds = new Set();
  /** @type {Map<string, number>} */
  const topFnDecls = new Map();
  /** @type {Set<string>} */
  const disqualified = new Set(reservedNames);

  // Pass 1: discover all identifiers, top-level function declarations, and disqualifiers
  /** @type {Array<'block' | 'obj'>} */
  const braceStack = [];
  let tplDepth = 0;
  for (let k = 0; k < n; k++) {
    const t = tokens[k];
    if (t.kind === 'tpl_open') { tplDepth++; braceStack.push('block'); continue; }
    if (t.kind === 'tpl_close') { tplDepth = Math.max(0, tplDepth - 1); braceStack.pop(); continue; }
    if (t.kind === 'punc' && t.text === '{') {
      const p = prevSig(k);
      const pt = p >= 0 ? tokens[p].text : '';
      const isBlock = pt === '' || pt === ')' || pt === 'else' || pt === 'do' || pt === 'try' || pt === 'finally' || pt === '=>' || pt === ';' || pt === '{' || pt === '}';
      braceStack.push(isBlock ? 'block' : 'obj');
      continue;
    }
    if (t.kind === 'punc' && t.text === '}') { braceStack.pop(); continue; }
    if (t.kind !== 'id') continue;

    allIds.add(t.text);
    if (t.text === 'eval' || t.text === 'with') return { code: bundledSource, renamedCount: 0 };

    const depth = braceStack.length + tplDepth;
    const pIdx = prevSig(k);
    const nIdx = nextSig(k);
    const pTxt = pIdx >= 0 ? tokens[pIdx].text : '';
    const nTxt = nIdx >= 0 ? tokens[nIdx].text : '';

    if (pTxt === 'function' && nTxt === '(') {
      if (depth === 0) {
        topFnDecls.set(t.text, (topFnDecls.get(t.text) || 0) + 1);
      } else {
        disqualified.add(t.text);
      }
      continue;
    }

    if (pTxt === 'const' || pTxt === 'let' || pTxt === 'var' || pTxt === 'class') {
      disqualified.add(t.text);
      continue;
    }

    if (pTxt === '.' || pTxt === '?.') {
      const objIdx = prevSig(pIdx);
      const objTxt = objIdx >= 0 ? tokens[objIdx].text : '';
      if (objTxt === 'window' || objTxt === 'globalThis' || objTxt === 'self') {
        disqualified.add(t.text);
      }
      continue;
    }

    // Object literal shorthand { fn } or destructuring
    const curBrace = braceStack.length > 0 ? braceStack[braceStack.length - 1] : 'block';
    if (curBrace === 'obj' && (pTxt === '{' || pTxt === ',') && (nTxt === ',' || nTxt === '}' || nTxt === '=')) {
      disqualified.add(t.text);
    }
    if (nTxt === '=>') disqualified.add(t.text);
  }

  // Pass 2: collect all safe non-property, non-object-key reference positions for eligible top-level functions
  /** @type {Map<string, Array<number>>} */
  const refIndices = new Map();
  /** @type {Array<'block' | 'obj'>} */
  const bStack2 = [];
  for (let k = 0; k < n; k++) {
    const t = tokens[k];
    if (t.kind === 'tpl_open') { bStack2.push('block'); continue; }
    if (t.kind === 'tpl_close') { bStack2.pop(); continue; }
    if (t.kind === 'punc' && t.text === '{') {
      const p = prevSig(k);
      const pt = p >= 0 ? tokens[p].text : '';
      const isBlock = pt === '' || pt === ')' || pt === 'else' || pt === 'do' || pt === 'try' || pt === 'finally' || pt === '=>' || pt === ';' || pt === '{' || pt === '}';
      bStack2.push(isBlock ? 'block' : 'obj');
      continue;
    }
    if (t.kind === 'punc' && t.text === '}') { bStack2.pop(); continue; }
    if (t.kind !== 'id') continue;

    if (t.text.length < 4 || topFnDecls.get(t.text) !== 1 || disqualified.has(t.text) || JS_RESERVED.has(t.text)) continue;

    const pIdx = prevSig(k);
    const nIdx = nextSig(k);
    const pTxt = pIdx >= 0 ? tokens[pIdx].text : '';
    const nTxt = nIdx >= 0 ? tokens[nIdx].text : '';

    if (pTxt === '.' || pTxt === '?.') continue;
    const curBrace = bStack2.length > 0 ? bStack2[bStack2.length - 1] : 'block';
    if (nTxt === ':' && curBrace === 'obj' && (pTxt === '{' || pTxt === ',')) continue;

    let arr = refIndices.get(t.text);
    if (!arr) { arr = []; refIndices.set(t.text, arr); }
    arr.push(k);
  }

  // Pass 3: assign shortest non-colliding names by total byte savings
  const candidates = [...refIndices.entries()]
    .filter(([, idxs]) => idxs.length >= 2)
    .sort((a, b) => (b[1].length * (b[0].length - 2)) - (a[1].length * (a[0].length - 2)));

  let genIdx = 0;
  let renamedCount = 0;
  for (const [origName, idxs] of candidates) {
    let shortName = '';
    while (true) {
      const cand = makeBundleShortFnName(genIdx++);
      if (!allIds.has(cand) && !JS_RESERVED.has(cand)) {
        shortName = cand;
        allIds.add(cand);
        break;
      }
    }
    if (shortName.length >= origName.length) continue;
    for (const idx of idxs) {
      tokens[idx].text = shortName;
    }
    renamedCount++;
  }

  return { code: tokens.map(t => t.text).join('').trim(), renamedCount };
}

/**
 * Compact HTML template while preserving build injection placeholders.
 * @param {string} htmlText
 * @returns {string}
 */
export function compactHtmlMarkup(htmlText) {
  const lines = String(htmlText || '')
    .replace(/\r\n/g, '\n')
    .replace(/<!--(?!\s*__INJECT_[A-Z_]+__\s*-->)[\s\S]*?-->/g, '')
    .split('\n')
    .map(line => {
      if (line === '  </script>' || line.includes('/* __INJECT_CSS__ */') || line.includes('/* __INJECT_JS__ */')) {
        return line;
      }
      return line.trim().replace(/\s{2,}/g, ' ');
    })
    .filter(line => line.length > 0);
  return lines.join('\n')
    .replace(/(?<!<!DOCTYPE html|<\/script)>\n<(?!\/?script>|!--)/gi, '><')
    .replace(/([^>])\n(?=<\/[a-z])/gi, '$1')
    .replace(/(<(?:span|strong|p|h[1-6]|label|button|div|summary|option)[^>]*>)\n(?![<\s]|\/\*)/gi, '$1');
}
