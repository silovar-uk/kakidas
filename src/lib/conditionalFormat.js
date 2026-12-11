// Derived view settings only. Never write formatting into an entry or its cloud payload.
export const FORMAT_STORAGE_KEY = "kakidas.conditional-format.v1";
const targets = ["outline", "paragraphHeading", "paragraphBody"];
const operators = ["contains", "notContains", "startsWith", "equals"];
export const isHexColor = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
export function normalizeFormatRules(input) {
  if (!Array.isArray(input)) return [];
  const ids = new Set();
  const rules = [];
  for (const r of input.slice(0, 200)) {
    if (!r || typeof r.id !== "string" || !r.id || ids.has(r.id) ||
      typeof r.keyword !== "string" || !r.keyword.trim() || r.keyword.length > 200 ||
      !targets.includes(r.target) || !operators.includes(r.operator) ||
      !(r.memoId === null || (typeof r.memoId === "string" && r.memoId))) continue;
    const style = {};
    for (const key of ["backgroundColor", "color", "borderColor"]) {
      if (isHexColor(r.style?.[key])) style[key] = r.style[key];
    }
    if (r.style?.fontWeight === 700) style.fontWeight = 700;
    if (!Object.keys(style).length) continue;
    ids.add(r.id);
    rules.push({id:r.id, enabled:r.enabled !== false, memoId:r.memoId, target:r.target,
      operator:r.operator, keyword:r.keyword, caseSensitive:r.caseSensitive === true, style});
  }
  return rules;
}
export function matchesFormat(text, rule) {
  const normalize = value => {
    const s = String(value ?? "").normalize("NFKC");
    return rule.caseSensitive ? s : s.toLowerCase();
  };
  const source = normalize(text);
  const key = normalize(rule.keyword).trim();
  if (!key || !source.trim() || !rule.enabled) return false;
  switch (rule.operator) {
    case "contains": return source.includes(key);
    case "notContains": return !source.includes(key);
    case "startsWith": return source.startsWith(key);
    case "equals": return source === key;
    default: return false;
  }
}
// Memo-specific rules precede global ones; within either scope the first matching
// rule wins per property. Independent properties may compose.
export function resolveFormat(rules, text, target, memoId) {
  const result = {};
  for (const scope of [memoId, null]) {
    if (scope === null && memoId === null && Object.keys(result).length) break;
    for (const r of rules) {
      if (r.memoId !== scope || r.target !== target || !matchesFormat(text, r)) continue;
      for (const [key, value] of Object.entries(r.style)) {
        if (!Object.hasOwn(result, key)) result[key] = value;
      }
    }
  }
  return result;
}

/** Quick add: exact normalized duplicate in the same scope/target is updated, not duplicated.
 * Put the touched rule first so a freshly chosen style actually wins within its scope.
 * Keep advanced conditions and the other style properties intact. */
export function upsertQuickFormat(rules, {id, keyword, memoId, target, property, color}) {
  const key = String(keyword ?? "").normalize("NFKC").trim().toLowerCase();
  if (!key || String(keyword).trim().length > 200 || !isHexColor(color) ||
      !["backgroundColor","color","borderColor"].includes(property) ||
      !targets.includes(target) || !(memoId === null || (typeof memoId === "string" && memoId))) {
    throw new Error("キーワード・色・対象を確認してください。");
  }
  const match = rules.find(r=>r.memoId===memoId && r.target===target && r.operator==="contains" &&
    !r.caseSensitive && r.keyword.normalize("NFKC").trim().toLowerCase()===key);
  if (!match && rules.length>=200) throw new Error("ルールは端末全体で200件までです。");
  const updated = {id:match?.id ?? id, enabled:true, memoId,target,operator:"contains",
    keyword:String(keyword).trim(),caseSensitive:false,style:{...match?.style,[property]:color}};
  return [updated,...rules.filter(r=>r.id!==updated.id)];
}

/** Delimiters are opt-in, so a literal phrase may still include punctuation. */
export function splitQuickKeywords(text, bulk = false) {
  const values = bulk ? String(text).split(/[、,，;；\n\r]+/) : [String(text)];
  const seen = new Set();
  return values.map(s=>s.trim()).filter(s=>{
    const key=s.normalize("NFKC").toLowerCase();
    if(!key || seen.has(key))return false;
    seen.add(key);return true;
  });
}
/** Stage all updates before the caller writes once. A failed batch changes nothing. */
export function applyQuickBatch(rules, inputs) {
  if (!inputs.length) return [...rules];
  return inputs.reduce((current,input)=>upsertQuickFormat(current,input),[...rules]);
}
