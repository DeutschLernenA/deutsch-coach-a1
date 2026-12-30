(() => {
  'use strict';

  const DAY = 86_400_000;
  const REVIEW_INTERVALS = Object.freeze([1, 3, 7, 14]);
  const SKILLS = Object.freeze({
    artikel: { label: 'Artikel / giống danh từ', terms: ['Artikel', 'Nomen', 'der die das', 'article', 'gender'] },
    plural: { label: 'Plural / số nhiều', terms: ['Plural', 'Mehrzahl', 'số nhiều'] },
    kasus: { label: 'Kasus / cách', terms: ['Kasus', 'Akkusativ', 'Dativ', 'Genitiv', 'case'] },
    negation: { label: 'Negation / phủ định', terms: ['Negation', 'nicht', 'kein', 'phủ định'] },
    verbposition: { label: 'Verbposition / trật tự từ', terms: ['Satzbau', 'Wortstellung', 'Verbposition', 'syntax', 'word order', 'Nebensatz'] },
    verben: { label: 'Verben / chia động từ', terms: ['Verben', 'Verb', 'Konjugation', 'verb'] },
    modalverben: { label: 'Modalverben', terms: ['Modalverben', 'Modal'] },
    praeposition: { label: 'Präpositionen / giới từ', terms: ['Präposition', 'preposition'] },
    fragesaetze: { label: 'Fragesätze / câu hỏi', terms: ['Fragen', 'Fragesatz', 'question'] },
    perfekt: { label: 'Perfekt / quá khứ', terms: ['Perfekt', 'Vergangenheit', 'past tense', 'past'] },
    wortschatz: { label: 'Wortschatz / từ vựng', terms: ['Wortschatz', 'Vokabel', 'vocabulary', 'vocab'] },
    lesen: { label: 'Lesen / đọc hiểu', terms: ['Lesen', 'Reading', 'reading'] },
    hoeren: { label: 'Hören / nghe hiểu', terms: ['Hören', 'Hoeren', 'Listening', 'listening'] },
    schreiben: { label: 'Schreiben / viết', terms: ['Schreiben', 'Writing', 'writing'] },
    grammatik: { label: 'Grammatik / ngữ pháp tổng hợp', terms: ['Grammatik', 'Grammar', 'grammar'] },
    allgemein: { label: 'Khác / chưa phân nhóm', terms: ['general', 'unknown', 'other'] }
  });

  function normalizeSkillTag(...values) {
    const text = values.filter((value) => value !== undefined && value !== null)
      .map((value) => String(value)).join(' ').toLocaleLowerCase('de-DE');
    if (!text.trim()) return 'allgemein';
    if (/artikel|article|der[– -]die[– -]das|gender|mạo từ|giống danh từ/.test(text)) return 'artikel';
    if (/plural|mehrzahl|số nhiều/.test(text)) return 'plural';
    if (/akkusativ|dativ|genitiv|kasus|\bcase\b|cách ngữ pháp/.test(text)) return 'kasus';
    if (/negation|\bnicht\b|\bkein\b|phủ định/.test(text)) return 'negation';
    if (/satzbau|wortstellung|verbposition|syntax|word order|nebensatz|trật tự từ/.test(text)) return 'verbposition';
    if (/modalverb|modalverben|modal/.test(text)) return 'modalverben';
    if (/präposition|praeposition|preposition|giới từ/.test(text)) return 'praeposition';
    if (/fragesatz|fragen|\bquestion\b|câu hỏi/.test(text)) return 'fragesaetze';
    if (/perfekt|vergangenheit|past tense|\bpast\b/.test(text)) return 'perfekt';
    if (/lesen|reading|đọc hiểu/.test(text)) return 'lesen';
    if (/hören|hoeren|listening|nghe hiểu/.test(text)) return 'hoeren';
    if (/schreiben|writing|viết/.test(text)) return 'schreiben';
    if (/wortschatz|vokabel|vocabulary|\bvocab\b|từ vựng/.test(text)) return 'wortschatz';
    if (/\bverb\b|\bverben\b|konjugation|chia động từ/.test(text)) return 'verben';
    if (/\bgrammar\b|grammatik|ngữ pháp/.test(text)) return 'grammatik';
    return 'allgemein';
  }

  function skillLabel(tag) {
    return SKILLS[tag]?.label || SKILLS[normalizeSkillTag(tag)].label;
  }

  function recordSkillResult(skillStats, tag, isCorrect, now = Date.now()) {
    const key = normalizeSkillTag(tag);
    const current = skillStats[key] && typeof skillStats[key] === 'object'
      ? skillStats[key]
      : { attempts: 0, correct: 0, incorrect: 0, firstAt: now, lastAt: now };
    current.attempts = Math.max(0, Number(current.attempts) || 0) + 1;
    current.correct = Math.max(0, Number(current.correct) || 0) + (isCorrect ? 1 : 0);
    current.incorrect = Math.max(0, Number(current.incorrect) || 0) + (isCorrect ? 0 : 1);
    current.firstAt = Number(current.firstAt) || now;
    current.lastAt = now;
    skillStats[key] = current;
    return current;
  }

  function diagnoseWeaknesses(skillStats, minAttempts = 5, minIncorrect = 2) {
    if (!skillStats || typeof skillStats !== 'object') return [];
    return Object.entries(skillStats)
      .map(([tag, raw]) => {
        const attempts = Math.max(0, Number(raw?.attempts) || 0);
        const correct = Math.max(0, Number(raw?.correct) || 0);
        const incorrect = Math.max(0, Number(raw?.incorrect) || 0);
        return { tag, label: skillLabel(tag), attempts, correct, incorrect, rate: attempts ? incorrect / attempts : 0, lastAt: Number(raw?.lastAt) || 0 };
      })
      .filter((item) => item.attempts >= minAttempts && item.incorrect >= minIncorrect)
      .sort((a, b) => b.rate - a.rate || b.incorrect - a.incorrect || b.lastAt - a.lastAt)
      .slice(0, 3);
  }

  function reviewPriority(item, now = Date.now()) {
    const due = Number(item?.due) || now;
    const overdueDays = Math.max(0, (now - due) / DAY);
    const lapses = Math.max(0, Number(item?.lapses) || 0);
    const wrongCount = Math.max(0, Number(item?.wrongCount) || 0);
    return overdueDays + Math.min(5, lapses) * 2 + Math.min(5, wrongCount);
  }

  function selectDueReviews(items, now = Date.now(), limit = 20, filterTag = null) {
    const selectedById = new Map();
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || typeof item !== 'object' || !item.id || Number(item.due) > now) continue;
      const tag = String(item.skillTag || item.topicTag || item.type || 'allgemein');
      if (filterTag && tag.toLocaleLowerCase() !== String(filterTag).toLocaleLowerCase()) continue;
      const previous = selectedById.get(String(item.id));
      if (!previous || Number(item.due) < Number(previous.due)) selectedById.set(String(item.id), item);
    }
    const groups = new Map();
    for (const item of selectedById.values()) {
      const tag = String(item.skillTag || item.topicTag || item.type || 'allgemein');
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag).push(item);
    }
    const groupRows = [...groups.entries()].map(([tag, queue]) => ({ tag, queue: queue.sort((a, b) => reviewPriority(b, now) - reviewPriority(a, now) || Number(a.due) - Number(b.due)) }));
    groupRows.sort((a, b) => reviewPriority(b.queue[0], now) - reviewPriority(a.queue[0], now));
    const output = [];
    while (output.length < Math.max(0, limit) && groupRows.some((group) => group.queue.length)) {
      for (const group of groupRows) {
        if (output.length >= limit) break;
        const item = group.queue.shift();
        if (item) output.push(item);
      }
    }
    return output;
  }

  function advanceReview(item, remembered, now = Date.now()) {
    const next = { ...item };
    if (remembered) {
      next.step = Math.min(3, Math.max(0, Number(next.step) || 0) + 1);
      next.due = now + REVIEW_INTERVALS[next.step] * DAY;
    } else {
      next.step = 0;
      next.due = now + REVIEW_INTERVALS[0] * DAY;
      next.lapses = Math.max(0, Number(next.lapses) || 0) + 1;
      next.wrongCount = Math.max(0, Number(next.wrongCount) || 0) + 1;
    }
    next.lastReviewedAt = now;
    return next;
  }

  window.DeutschCoachEngine = Object.freeze({
    DAY,
    REVIEW_INTERVALS,
    SKILLS,
    normalizeSkillTag,
    skillLabel,
    recordSkillResult,
    diagnoseWeaknesses,
    selectDueReviews,
    advanceReview
  });
})();