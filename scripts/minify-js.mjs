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
 * Lexer-safe JavaScript compactor (zero runtime/build dependencies).
 * @param {string} source
 * @returns {string}
 */
export function compactJavaScript(source) {
  const src = String(source || '').replace(/\r\n/g, '\n');
  const len = src.length;
  /** @type {Array<string>} */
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
   */
  const emitToken = (text, nextExpectRegex, nextWord, nextChar) => {
    if (out.length > 0) {
      if (text === '}' && out[out.length - 1] === ';') {
        const beforeSemi = out.length >= 2 ? out[out.length - 2] : '';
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
          out.push('\n');
        }
      } else if (pendingSpace) {
        const prevChunk = out[out.length - 1];
        const prevEnd = prevChunk ? prevChunk[prevChunk.length - 1] : '';
        const curStart = text[0] || '';
        const needsSpace =
          (isIdentPart(prevEnd) && isIdentPart(curStart)) ||
          (prevEnd === '+' && curStart === '+') ||
          (prevEnd === '-' && curStart === '-') ||
          (prevEnd === '/' && curStart === '/');
        if (needsSpace) out.push(' ');
      }
    }
    pendingSpace = false;
    pendingNewline = false;
    out.push(text);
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
      emitToken(buf, false, '', quote);
      continue;
    }

    // Template literal start
    if (ch === '`') {
      i += 1;
      const chunk = consumeTemplateChunk('`', false);
      if (chunk.openedExpr) {
        templateBraceStack.push(0);
        templateIsHtmlStack.push(chunk.isHtml);
        emitToken(chunk.text, true, '', '{');
      } else {
        emitToken(chunk.text, false, '', '`');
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
      emitToken(buf, false, '', '/');
      continue;
    }

    // Identifier / Keyword
    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < len && isIdentPart(src[end])) end += 1;
      const word = src.slice(i, end);
      i = end;
      const canPrecedeRegex = REGEX_PRECEDING_KEYWORDS.has(word);
      emitToken(word, canPrecedeRegex, word, word[word.length - 1]);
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
      emitToken(num, false, '', num[num.length - 1]);
      continue;
    }

    // Braces inside template `${ ... }`
    if (ch === '{') {
      if (templateBraceStack.length > 0) {
        templateBraceStack[templateBraceStack.length - 1] += 1;
      }
      i += 1;
      emitToken('{', true, '', '{');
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
            emitToken(chunk.text, true, '', '{');
          } else {
            emitToken(chunk.text, false, '', '`');
          }
          continue;
        }
        templateBraceStack[templateBraceStack.length - 1] = depth - 1;
      }
      i += 1;
      emitToken('}', true, '', '}');
      continue;
    }

    // Parentheses tracking for `if (...) /regex/`
    if (ch === '(') {
      parenIsControlStack.push(CONTROL_PAREN_KEYWORDS.has(lastWord));
      i += 1;
      emitToken('(', true, '', '(');
      continue;
    }
    if (ch === ')') {
      const wasControl = parenIsControlStack.length > 0 ? Boolean(parenIsControlStack.pop()) : false;
      i += 1;
      emitToken(')', wasControl, '', ')');
      continue;
    }

    // Multi-char operators
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (three === '===' || three === '!==' || three === '>>>' || three === '**=' || three === '<<=' || three === '>>=' || three === '&&=' || three === '||=' || three === '??=' || three === '...') {
      i += 3;
      emitToken(three, true, '', three[2]);
      continue;
    }
    if (two === '++' || two === '--') {
      const isPostfix = !expectRegex && lastSignificantChar !== '' && !pendingNewline;
      i += 2;
      emitToken(two, !isPostfix, '', two[1]);
      continue;
    }
    if (two === '=>' || two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||' || two === '??' || two === '+=' || two === '-=' || two === '*=' || two === '/=' || two === '%=' || two === '&=' || two === '|=' || two === '^=' || two === '<<' || two === '>>' || two === '**' || two === '?.') {
      i += 2;
      emitToken(two, two !== '?.', '', two[1]);
      continue;
    }

    // Single-char punctuation
    i += 1;
    const nextExpectsRegex = ch !== ']' && ch !== '.';
    emitToken(ch, nextExpectsRegex, '', ch);
  }

  return out.join('').trim();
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
