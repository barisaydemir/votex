/**
 * innoScript.js — Inno Setup betiklerinin STATİK denetimi (tek kaynak).
 *
 * Neden: tanımsız bir sabit (`{userprofile}`) ya da tanımsız bir `{code:...}`
 * fonksiyonu DERLEMEDE görünmez, KURULUM ANINDA patlar ("Runtime error …
 * Unknown constant") ve kullanıcı yarıda kalmış bir kurulumla kalır — 0.4.333
 * Artemis paketi böyle kırıldı.
 *
 * Bu modülü hem `scripts/installerScript.test.js` (bugünkü betikler) hem de
 * `scripts/installerScan.mjs` (git geçmişindeki betikler) okur; ikinci bir
 * sabit listesi/eşleme yazma.
 */

/** Inno Setup 6'da tanımlı, bu paketlerde kullanılan sabitler. */
export const KNOWN_INNO_CONSTANTS = new Set([
  "app",
  "autodesktop",
  "autopf",
  "cmd",
  "group",
  "localappdata",
  "pf",
  "tmp",
  "userappdata",
  "userdesktop",
  "userdocs",
  "userpf",
  "userprograms",
  "userstartmenu",
]);

const TOKEN = /^\{[a-z][a-z0-9]*\}$/;
const CODE_TOKEN = /\{code:([A-Za-z_][A-Za-z0-9_]*)/g;

/** Metindeki sabit adlarını döndürür (GUID'ler, `{#...}`, `{%...}` hariç). */
export function innoConstantsIn(text) {
  const out = new Set();
  for (const match of String(text ?? "").matchAll(/\{[^{}]*\}/g)) {
    const token = match[0];
    if (TOKEN.test(token)) out.add(token.slice(1, -1));
  }
  return [...out].sort();
}

/** Tanımsız sabit adları (boş dizi = betik kurulabilir). */
export function unknownInnoConstants(text, known = KNOWN_INNO_CONSTANTS) {
  return innoConstantsIn(text).filter((name) => !known.has(name));
}

/**
 * `{code:Fonksiyon}` sabitlerinin adları. Bu sabit de kurulum ANINDA çözülür:
 * tanımsız bir fonksiyon adı "Unknown identifier" olarak patlar.
 */
export function codeConstantNames(text) {
  const out = new Set();
  for (const match of String(text ?? "").matchAll(CODE_TOKEN)) out.add(match[1]);
  return [...out].sort();
}

/** Betikte tanımlı fonksiyon/prosedür adları. */
export function declaredFunctions(text) {
  const out = new Set();
  for (const match of String(text ?? "").matchAll(
    /^\s*(?:function|procedure)\s+([A-Za-z_][A-Za-z0-9_]*)/gim,
  )) {
    out.add(match[1]);
  }
  return out;
}

/** Tanımsız `{code:...}` sabitleri (boş dizi = hepsi [Code]'da tanımlı). */
export function unknownCodeConstants(text) {
  const declared = declaredFunctions(text);
  return codeConstantNames(text).filter((name) => !declared.has(name));
}

/**
 * Bir betiğin kurulum anında patlatacak sabit sorunları (boş dizi = temiz).
 * @returns {string[]} insan okur açıklamalar
 */
export function innoScriptProblems(text) {
  const problems = unknownInnoConstants(text).map(
    (name) => `tanımsız sabit {${name}} — kurulumda "Unknown constant"`,
  );
  for (const name of unknownCodeConstants(text)) {
    problems.push(`tanımsız kod sabiti {code:${name}} — [Code]'da tanımlı değil`);
  }
  return problems;
}
