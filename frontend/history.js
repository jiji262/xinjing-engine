/* 首页、名片页和答题引擎共用的本机记录。沿用已有存储键。 */
(() => {
  'use strict';

  const globalKey = 'xinjing:global:history';
  const testPrefix = 'xinjing:thist:';
  const mbtiKeys = ['xinjing:mbti:history', 'xinjing:mbti:sjt:history'];

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function keys() {
    try { return Object.keys(localStorage); }
    catch { return []; }
  }

  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function latestDraft(catalog) {
    let latest = null;
    for (const key of keys()) {
      const match = /^xinjing:(?:draft:([^:]+)|mbti:draft):(\d+)$/.exec(key);
      if (!match) continue;
      const testId = match[1] || 'mbti';
      if (!catalog[testId] || catalog[testId].ephemeralDefault) continue;
      const count = Number(match[2]);
      const draft = read(key, null);
      const done = Object.keys(draft?.answers || {}).length;
      const savedAt = String(draft?.savedAt || '');
      if (done && done <= count && (!latest || savedAt > latest.savedAt)) {
        latest = { testId, count, done, savedAt };
      }
    }
    return latest;
  }

  function testHistoryKeys(testId) {
    if (!testId) return keys().filter(key => key.startsWith(testPrefix) || mbtiKeys.includes(key));
    return testId === 'mbti' ? [testPrefix + testId, ...mbtiKeys] : [testPrefix + testId];
  }

  function retain(key, predicate) {
    const list = read(key, []);
    const kept = Array.isArray(list) ? list.filter(predicate) : [];
    if (kept.length) localStorage.setItem(key, JSON.stringify(kept));
    else localStorage.removeItem(key);
  }

  function clear(testId) {
    for (const key of testHistoryKeys(testId)) localStorage.removeItem(key);
    if (testId) retain(globalKey, item => item?.testId !== testId);
    else localStorage.removeItem(globalKey);
  }

  function entryId(entry) {
    return entry.recId ?? entry.snapshot?.id;
  }

  function removeEntry(entry) {
    const id = entryId(entry);
    if (id != null) {
      for (const key of testHistoryKeys(entry.testId)) {
        retain(key, item => String(item?.id) !== String(id));
      }
    }
    // 缺少标识时只删除选中的原始名片，避免将未知副本误认为同条记录。
    const list = read(globalKey, []);
    if (!Array.isArray(list)) return;
    const index = list.findIndex(item => item?.testId === entry.testId && (
      id == null ? JSON.stringify(item) === JSON.stringify(entry) : String(entryId(item)) === String(id)
    ));
    if (index < 0) return;
    list.splice(index, 1);
    if (list.length) localStorage.setItem(globalKey, JSON.stringify(list));
    else localStorage.removeItem(globalKey);
  }

  window.XinjingHistory = { globalKey, formatTime, latestDraft, clear, entryId, removeEntry,
    hasTestHistory: () => testHistoryKeys().length > 0 };
})();
