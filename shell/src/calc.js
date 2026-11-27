'use strict';
// Inline calculator for the start menu search box. A small recursive-descent parser:
// numbers, + - * / % ^, parentheses, unary minus, and a few functions. Never uses eval.
// Works in Node (require) and in the sandboxed renderer (window.AuroraCalc).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const FUNCS = { sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log };
  const CONSTS = { pi: Math.PI, e: Math.E };
  const MAX_LEN = 200;

  function tokenize(s) {
    const out = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      const num = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i));
      if (num) { out.push({ t: 'n', v: parseFloat(num[0]) }); i += num[0].length; continue; }
      const id = /^[a-z]+/i.exec(s.slice(i));
      if (id) { out.push({ t: 'id', v: id[0].toLowerCase() }); i += id[0].length; continue; }
      if ('+-*/%^(),'.includes(c)) { out.push({ t: c }); i++; continue; }
      if (c === '×') { out.push({ t: '*' }); i++; continue; }
      if (c === '÷') { out.push({ t: '/' }); i++; continue; }
      throw new Error('Unexpected character');
    }
    return out;
  }

  function parse(tokens) {
    let p = 0; let depth = 0;
    const peek = () => tokens[p]; const take = (t) => { if (!tokens[p] || tokens[p].t !== t) throw new Error('Expected ' + t); return tokens[p++]; };
    function expr() { let v = term(); while (peek() && (peek().t === '+' || peek().t === '-')) { const op = tokens[p++].t; const r = term(); v = op === '+' ? v + r : v - r; } return v; }
    function term() {
      let v = unary();
      while (peek() && ('*/%'.includes(peek().t))) {
        const op = tokens[p++].t; const r = unary();
        if ((op === '/' || op === '%') && r === 0) throw new Error('Division by zero');
        v = op === '*' ? v * r : op === '/' ? v / r : v % r;
      }
      return v;
    }
    function unary() { if (peek() && peek().t === '-') { p++; return -unary(); } if (peek() && peek().t === '+') { p++; return unary(); } return power(); }
    function power() { const b = atom(); if (peek() && peek().t === '^') { p++; return Math.pow(b, unary()); } return b; }
    function atom() {
      const tk = peek(); if (!tk) throw new Error('Unexpected end');
      if (++depth > 50) throw new Error('Too deep');
      try {
        if (tk.t === 'n') { p++; return tk.v; }
        if (tk.t === '(') { p++; const v = expr(); take(')'); return v; }
        if (tk.t === 'id') {
          p++;
          if (Object.prototype.hasOwnProperty.call(CONSTS, tk.v)) return CONSTS[tk.v];
          if (Object.prototype.hasOwnProperty.call(FUNCS, tk.v)) { take('('); const v = expr(); take(')'); return FUNCS[tk.v](v); }
          throw new Error('Unknown name');
        }
        throw new Error('Unexpected token');
      } finally { depth--; }
    }
    const v = expr();
    if (p !== tokens.length) throw new Error('Trailing input');
    return v;
  }

  // Looks like a calculation? Needs at least one operator or function, so "7zip" or "2048" are not math.
  function looksLikeMath(q) {
    const s = String(q || '').trim().replace(/^=/, '');
    if (!s || s.length > MAX_LEN) return false;
    return /^[\d\s.+\-*/%^()×÷,a-z]+$/i.test(s) && (/\d\s*[+\-*/%^×÷]\s*[\d(.a-z]/i.test(s) || /^(sqrt|abs|round|floor|ceil|sin|cos|tan|log|ln)\s*\(/i.test(s) || /^=/.test(String(q).trim()));
  }
  // Returns { value, text } or null when the query is not a valid calculation.
  function evaluate(q) {
    if (!looksLikeMath(q)) return null;
    try {
      const v = parse(tokenize(String(q).trim().replace(/^=/, '')));
      if (!Number.isFinite(v)) return null;
      const text = Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-9 && v !== 0) ? v.toExponential(6) : String(Math.round(v * 1e10) / 1e10);
      return { value: v, text };
    } catch (_) { return null; }
  }
  return { evaluate, looksLikeMath };
});
