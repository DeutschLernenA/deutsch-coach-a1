(() => {
  'use strict';
  const DAY = 86400000;
  const REVIEW_DAYS = Object.freeze([1, 3, 7, 14, 30, 60]);
  const POS_LABELS = Object.freeze({
    noun:'Danh từ',verb:'Động từ',adj:'Tính từ',adv:'Trạng từ',pron:'Đại từ',
    prep:'Giới từ',conj:'Liên từ',part:'Tiểu từ',num:'Số từ',aux:'Trợ động từ',
    art:'Mạo từ',interj:'Thán từ'
  });
  const clean = (value) => String(value ?? '').trim();
  const unique = (values) => [...new Set(values.filter(Boolean))];
  const entryId = (entry) => String(entry?.ankiNoteId ?? '');
  const posOf = (entry) => Array.isArray(entry?.partOfSpeech) ? entry.partOfSpeech : [];
  const isNoun = (entry) => posOf(entry).includes('noun');
  const isVerb = (entry) => posOf(entry).includes('verb');
  const meaningsOf = (entry) => (Array.isArray(entry?.meanings) ? entry.meanings : [])
    .filter((meaning) => clean(meaning?.definitionEN))
    .map((meaning) => ({
      partOfSpeech: meaning.partOfSpeechRaw || '',
      text: clean(meaning.definitionEN),
      exampleDE: clean(meaning.exampleDE),
      exampleEN: clean(meaning.exampleEN)
    }));
  function wordOf(entry) {
    const german = entry?.german || {};
    if (isNoun(entry)) {
      const lemma = clean(german.lemma || german.display).replace(/^(der|die|das)\s+/i, '').split(',')[0].trim();
      const article = german.articleStatus === 'source-agrees' ? clean(german.article || german.articleInDisplay) : '';
      return (article ? article + ' ' : '') + (lemma || clean(german.display));
    }
    const source = clean(german.display || german.lemma);
    return isVerb(entry) ? source.split(',')[0].trim() : (clean(german.lemma).split(',')[0].trim() || source);
  }
  function displayForms(entry) {
    const forms = Array.isArray(entry?.conjugation?.forms) ? entry.conjugation.forms : [];
    return forms.map((form) => ({ person: clean(form.person), form: clean(form.form) }))
      .filter((form) => form.person && form.form);
  }
  function examplesOf(entry) {
    const fromMeanings = meaningsOf(entry).map((meaning) => ({ de: meaning.exampleDE, en: meaning.exampleEN }));
    const fromExamples = (Array.isArray(entry?.examples) ? entry.examples : []).map((example) => ({ de: clean(example?.de), en: clean(example?.en) }));
    const seen = new Set();
    return [...fromMeanings, ...fromExamples].filter((item) => {
      if (!item.de) return false;
      const key = item.de + '\u0000' + item.en;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function articleOf(entry) {
    const german = entry?.german || {};
    if (german.articleStatus !== 'source-agrees') return '';
    const article = clean(german.article || german.articleInDisplay);
    return ['der', 'die', 'das'].includes(article) ? article : '';
  }
  function pluralOf(entry) {
    const plural = entry?.plural || entry?.german?.plural || {};
    return plural.status === 'explicit-form-present' ? clean(plural.fullForm || plural.explicitForm) : '';
  }
  function explanationOf(entry) {
    const german = entry?.german || {};
    const meanings = meaningsOf(entry);
    const plural = german.plural || entry?.plural || {};
    return {
      word: wordOf(entry),
      level: clean(entry?.level) || 'Unclassified',
      rank: Number.isFinite(Number(entry?.rank)) ? Number(entry.rank) : null,
      pos: posOf(entry).map((tag) => POS_LABELS[tag] || tag),
      ipa: clean(entry?.ipa),
      meanings,
      primaryMeaning: meanings[0]?.text || '',
      examples: examplesOf(entry),
      article: articleOf(entry),
      genderStatus: clean(german.articleStatus),
      genderCandidates: Array.isArray(german.genderCandidates) ? german.genderCandidates : [],
      pluralNotation: clean(plural.sourceNotation),
      explicitPlural: pluralOf(entry),
      conjugationForms: displayForms(entry),
      conjugationText: clean(entry?.conjugation?.text),
      wordFamily: entry?.wordFamily || null,
      qualityFlags: Array.isArray(entry?.quality?.flags) ? entry.quality.flags : [],
      hasMeaning: meanings.length > 0
    };
  }
  function samePartOfSpeech(a, b) {
    return posOf(a).some((tag) => posOf(b).includes(tag));
  }
  function shuffled(items, random = Math.random) {
    const values = [...items];
    for (let index = values.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1));
      [values[index], values[swap]] = [values[swap], values[index]];
    }
    return values;
  }
  function distractorsFor(entry, pool, getValue, answer, count = 3, random = Math.random) {
    const groups = [
      pool.filter((candidate) => entryId(candidate) !== entryId(entry) && clean(candidate.level) === clean(entry.level) && samePartOfSpeech(candidate, entry)),
      pool.filter((candidate) => entryId(candidate) !== entryId(entry) && samePartOfSpeech(candidate, entry)),
      pool.filter((candidate) => entryId(candidate) !== entryId(entry))
    ];
    const values = [];
    for (const group of groups) {
      for (const value of shuffled(group, random).map(getValue)) {
        const normalized = clean(value);
        if (!normalized || normalized.toLocaleLowerCase() === clean(answer).toLocaleLowerCase()) continue;
        if (!values.some((item) => item.toLocaleLowerCase() === normalized.toLocaleLowerCase())) values.push(normalized);
        if (values.length >= count) return values;
      }
    }
    return values;
  }
  function makeQuestion(entry, pool, direction = 'mixed', random = Math.random) {
    const detail = explanationOf(entry);
    if (!detail.word || !detail.primaryMeaning) return null;
    let selected = direction;
    if (direction === 'mixed') {
      const roll = random();
      if (roll < 0.16 && detail.conjugationForms.length) selected = 'form';
      else if (roll < 0.28 && detail.article) selected = 'article';
      else selected = roll < 0.62 ? 'meaning' : 'word';
    }
    let answer = '';
    let prompt = '';
    let getValue = null;
    if (selected === 'form') {
      const forms = detail.conjugationForms;
      if (!forms.length) selected = 'meaning';
      else {
        const form = forms[Math.floor(random() * forms.length)];
        answer = form.form;
        prompt = 'Welche Form passt zu „' + form.person + '“ beim Verb „' + detail.word + '“?';
        getValue = (candidate) => explanationOf(candidate).conjugationForms.find((item) => item.person === form.person)?.form || '';
      }
    }
    if (selected === 'article') {
      if (!detail.article) selected = 'meaning';
      else {
        answer = detail.article;
        prompt = 'Welcher Artikel gehört zum Nomen „' + detail.word.replace(/^(der|die|das)\s+/i, '') + '“?';
      }
    }
    if (selected === 'word') {
      answer = detail.word;
      prompt = 'Which German word or expression means “' + detail.primaryMeaning + '”?';
      getValue = (candidate) => explanationOf(candidate).word;
    } else if (selected === 'meaning') {
      answer = detail.primaryMeaning;
      prompt = 'What does “' + detail.word + '” mean?';
      getValue = (candidate) => explanationOf(candidate).primaryMeaning;
    }
    let options;
    if (selected === 'article') {
      options = ['der', 'die', 'das'];
    } else if (selected === 'form') {
      options = [answer, ...distractorsFor(entry, pool.filter((candidate) => explanationOf(candidate).conjugationForms.length), getValue, answer, 3, random)];
    } else {
      options = [answer, ...distractorsFor(entry, pool, getValue, answer, 3, random)];
    }
    const distinct = unique(options);
    if (distinct.length < 3) return null;
    const finalOptions = shuffled(distinct, random);
    return {
      id: 'anki-' + entryId(entry) + '-' + selected,
      sourceEntryId: entryId(entry),
      direction: selected,
      promptLabel: selected === 'word' ? 'Tìm từ tiếng Đức' : (selected === 'form' ? 'Chia động từ' : (selected === 'article' ? 'Mạo từ' : 'Chọn nghĩa đúng')),
      prompt,
      answer,
      options: finalOptions,
      answerIndex: finalOptions.indexOf(answer),
      explanation: detail
    };
  }

  function applyRating(previous, rating, now = Date.now()) {
    const before = previous && typeof previous === 'object' ? previous : {};
    const next = {
      seen: Math.max(0, Number(before.seen) || 0) + 1,
      correct: Math.max(0, Number(before.correct) || 0),
      incorrect: Math.max(0, Number(before.incorrect) || 0),
      streak: Math.max(0, Number(before.streak) || 0),
      step: Math.max(0, Math.min(REVIEW_DAYS.length - 1, Number(before.step) || 0)),
      dueAt: Number(before.dueAt) || 0,
      lastSeenAt: now,
      lastRating: rating
    };
    if (rating === 'again') {
      next.incorrect += 1; next.streak = 0; next.step = 0;
      next.dueAt = now + 10 * 60 * 1000; next.status = 'learning';
    } else if (rating === 'hard') {
      next.correct += 1; next.streak += 1;
      next.dueAt = now + DAY; next.status = 'learning';
    } else {
      next.correct += 1; next.streak += 1;
      const advance = rating === 'easy' ? 2 : 1;
      const intervalIndex = Math.min(REVIEW_DAYS.length - 1, next.step + (rating === 'easy' ? 1 : 0));
      const multiplier = rating === 'easy' ? 1.5 : 1;
      next.dueAt = now + Math.round(REVIEW_DAYS[intervalIndex] * multiplier * DAY);
      next.step = Math.min(REVIEW_DAYS.length - 1, next.step + advance);
      next.status = next.streak >= 2 && (Number(before.dueAt) || 0) <= now ? 'known' : 'learning';
    }
    return next;
  }
  function progressOf(root, id) {
    const cards = root && typeof root === 'object' && root.cards && typeof root.cards === 'object' ? root.cards : {};
    return cards[id] && typeof cards[id] === 'object'
      ? cards[id] : { seen: 0, correct: 0, incorrect: 0, streak: 0, step: 0, dueAt: 0 };
  }
  window.DeutschCoachVocabEngine = Object.freeze({
    DAY, REVIEW_DAYS, POS_LABELS, wordOf, meaningsOf, displayForms, examplesOf,
    articleOf, pluralOf, explanationOf, makeQuestion, distractorsFor, applyRating, progressOf
  });
})();