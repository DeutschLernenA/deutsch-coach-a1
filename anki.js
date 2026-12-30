(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const POS_LABELS = {
    noun: 'Danh từ', verb: 'Động từ', adj: 'Tính từ', adv: 'Trạng từ', pron: 'Đại từ',
    prep: 'Giới từ', conj: 'Liên từ', part: 'Tiểu từ', num: 'Số từ', aux: 'Trợ động từ',
    art: 'Mạo từ', interj: 'Thán từ'
  };
  let dataset = null;
  let loading = null;
  let searchText = '';
  let posFilter = 'all';
  let showDrafts = true;
  let levelFilter = 'all';
  let visibleLimit = 100;

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const api = () => window.DeutschCoach || null;
  const state = () => api()?.getState?.() || null;
  const hasGermanWord = (entry) => Boolean(entry?.german?.display || entry?.german?.lemma);
  const isNoun = (entry) => (entry?.partOfSpeech || []).includes('noun');
  const englishMeanings = (entry) => (entry?.meanings || []).map((meaning) => meaning.definitionEN).filter(Boolean);
  const hasEnglishMeaning = (entry) => englishMeanings(entry).length > 0;
  const primaryMeaning = (entry) => englishMeanings(entry)[0] || 'No English gloss in source';
  const article = (entry) => entry?.german?.articleStatus === 'source-agrees'
    ? (entry.german.article || entry.german.articleInDisplay || '') : '';
  const pluralData = (entry) => entry?.plural || entry?.german?.plural || {};
  const pluralForm = (entry) => pluralData(entry).status === 'explicit-form-present'
    ? (pluralData(entry).fullForm || pluralData(entry).explicitForm || '') : '';
  const LEVELS = ['A1', 'A2', 'B1', 'B2+'];
  const levelFilterLabel = (level) => level === 'B2+' ? 'B2+ · nguồn gộp B2/C1' : level;
  const FLAG_LABELS = {
    possible_same_lemma_different_entry: 'Có cùng lemma nhưng khác từ loại/nghĩa; được giữ riêng.',
    missing_or_ambiguous_plural_information: 'Nguồn thiếu hoặc không ghi rõ dạng số nhiều.',
    ambiguous_gender: 'Nguồn có nhiều khả năng về giống danh từ.',
    singular_article_not_available: 'Không có mạo từ số ít xác định trong nguồn.',
    article_gender_conflict: 'Mạo từ hiển thị và trường giống trong nguồn mâu thuẫn.',
    missing_primary_english_meaning: 'Thiếu nghĩa tiếng Anh chính.',
    B2_plus_not_split_into_B2_and_C1: 'Nguồn chỉ ghi B2+; không thể xác định riêng B2 hay C1.',
    missing_IPA: 'Nguồn thiếu phiên âm IPA.',
    missing_verb_conjugation: 'Nguồn thiếu bảng chia động từ.'
  };

  const firstExample = (entry) => (entry?.examples || []).find((example) => example.de) || null;

  function loadDataset() {
    if (dataset) return Promise.resolve(dataset);
    if (loading) return loading;
    loading = Promise.all(Array.from({ length: 6 }, (_, index) => {
      const name = `data/anki-full-${String(index).padStart(2, '0')}.txt`;
      return fetch(name).then((response) => {
        if (!response.ok) throw new Error(`Không tải được phần dữ liệu Anki ${index + 1}/6 (${response.status}).`);
        return response.text();
      });
    })).then(async (chunks) => {
      const base64 = chunks.join('').replace(/\s+/g, '');
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('Trình duyệt chưa hỗ trợ giải nén bộ từ vựng ngoại tuyến. Hãy cập nhật Chrome, Edge, Firefox hoặc Safari.');
      }
      const decompressed = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const data = await new Response(decompressed).json();
      if (data.schemaVersion !== 2 || !Array.isArray(data.entries) || data.entries.length !== 5009) {
        throw new Error('Kho từ vựng toàn bộ không đúng phiên bản hoặc thiếu bản ghi (yêu cầu 5.009 mục).');
      }
      const uniqueIds = new Set(data.entries.map((entry) => entry.ankiNoteId));
      if (uniqueIds.size !== data.entries.length) throw new Error('Kho Anki có ID ghi chú bị trùng.');
      dataset = data;
      return data;
    }).finally(() => { loading = null; });
    return loading;
  }

  function allEntries() {
    return dataset?.entries || [];
  }

  function currentEntries() {
    return allEntries().filter((entry) => {
      if (!showDrafts && !hasEnglishMeaning(entry)) return false;
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (posFilter !== 'all' && !(entry.partOfSpeech || []).includes(posFilter)) return false;
      if (!searchText) return true;
      const haystack = [entry.german?.display, entry.german?.lemma, ...(entry.meanings || []).map((meaning) => meaning.definitionEN), ...(entry.examples || []).flatMap((example) => [example.de, example.en])].join(' ').toLocaleLowerCase();
      return haystack.includes(searchText);
    });
  }

  function renderSummary() {
    const entries = allEntries();
    const counts = dataset?.auditSummary?.levels || {};
    const withMeaning = entries.filter(hasEnglishMeaning).length;
    const missingMeaning = entries.length - withMeaning;
    const nounCount = entries.filter(isNoun).length;
    const pluralUnknown = dataset?.auditSummary?.missingPluralInformation ?? 254;
    const articleConflicts = dataset?.auditSummary?.articleGenderConflicts ?? 13;
    const warningCount = entries.filter((entry) => (entry.quality?.flags || []).some((flag) => flag !== 'B2_plus_not_split_into_B2_and_C1')).length;
    const host = $('ankiSummary');
    if (host) host.innerHTML = `<div class="notice small"><b>${entries.length.toLocaleString('vi-VN')} mục từ vựng từ gói Anki gốc</b> · A1 ${counts.A1 || 0} · A2 ${counts.A2 || 0} · B1 ${(counts.B1 || 0).toLocaleString('vi-VN')} · B2+ ${(counts['B2+'] || 0).toLocaleString('vi-VN')}.</div><p class="small muted">${withMeaning.toLocaleString('vi-VN')} mục có nghĩa tiếng Anh · ${missingMeaning} mục thiếu nghĩa chính · ${nounCount.toLocaleString('vi-VN')} danh từ · ${pluralUnknown} mục thiếu/không rõ số nhiều · ${articleConflicts} xung đột mạo từ. Có ${warningCount.toLocaleString('vi-VN')} mục mang cờ cần rà soát; vẫn hiển thị trong kho, nhưng chỉ kiểm tra mạo từ/số nhiều khi nguồn xác nhận.</p><p class="small muted">Nguồn gộp B2+: không thể tách chính xác B2 với C1. Gói gốc không có nghĩa tiếng Việt hoặc chủ đề chuẩn hóa; không tự bịa các trường này.</p>`;
    const level = $('ankiLevelFilter');
    if (level && level.options.length <= 1) {
      LEVELS.forEach((tag) => {
        const option = document.createElement('option');
        option.value = tag;
        option.textContent = `${levelFilterLabel(tag)} (${(counts[tag] || 0).toLocaleString('vi-VN')})`;
        level.append(option);
      });
    }
    const pos = $('ankiPosFilter');
    if (pos && pos.options.length <= 1) {
      const posCounts = new Map();
      entries.forEach((entry) => (entry.partOfSpeech || []).forEach((tag) => posCounts.set(tag, (posCounts.get(tag) || 0) + 1)));
      [...posCounts.entries()].sort((a, b) => b[1] - a[1]).forEach(([tag, count]) => {
        const option = document.createElement('option');
        option.value = tag;
        option.textContent = `${POS_LABELS[tag] || tag} (${count.toLocaleString('vi-VN')})`;
        pos.append(option);
      });
    }
  }

  function renderEntry(entry) {
    const meaning = englishMeanings(entry).slice(0, 3).join('; ') || 'Không có nghĩa tiếng Anh trong nguồn.';
    const example = firstExample(entry);
    const nounArticle = article(entry);
    const pluralInfo = pluralData(entry);
    const plural = pluralInfo.sourceNotation
      ? `<div class="small muted">Ký hiệu số nhiều từ nguồn: <b>${esc(pluralInfo.sourceNotation)}</b> · chưa tự khai triển thành dạng đầy đủ</div>`
      : (pluralForm(entry) ? `<div class="small muted">Số nhiều theo nguồn: <b>${esc(pluralForm(entry))}</b></div>` : (isNoun(entry) ? '<div class="small muted">Nguồn không cung cấp dạng số nhiều rõ ràng.</div>' : ''));
    const flags = (entry.quality?.flags || []).filter((flag) => FLAG_LABELS[flag] && flag !== 'B2_plus_not_split_into_B2_and_C1');
    const status = flags.length
      ? `<span class="pill warning">${esc(entry.level || 'Chưa phân loại')} · cần lưu ý</span>`
      : `<span class="pill">${esc(entry.level || 'Chưa phân loại')}</span>`;
    const exampleHtml = example ? `<div class="anki-example"><b>${esc(example.de || '')}</b>${example.en ? `<div class="small muted">${esc(example.en)}</div>` : ''}</div>` : '';
    const conjugation = entry.conjugation?.forms?.length
      ? `<details class="small"><summary>Bảng chia động từ theo nguồn</summary>${entry.conjugation.forms.map((form) => `<div>${esc(form.person)}: <b>${esc(form.form)}</b></div>`).join('')}</details>` : '';
    const flagHtml = flags.length
      ? `<details class="small mt-8"><summary>Lưu ý chất lượng dữ liệu (${flags.length})</summary><ul>${flags.map((flag) => `<li>${esc(FLAG_LABELS[flag] || flag)}</li>`).join('')}</ul></details>` : '';
    const display = entry.german?.display || entry.german?.lemma || '—';
    return `<article class="anki-entry"><div class="row"><span class="anki-pos">${esc((entry.partOfSpeech || []).map((tag) => POS_LABELS[tag] || tag).join(' · ') || 'Chưa rõ loại từ')}</span>${status}</div><h3>${esc(display)}</h3>${entry.ipa ? `<div class="small muted">/${esc(entry.ipa)}/</div>` : ''}${nounArticle ? `<div class="small">Mạo từ theo nguồn: <b>${esc(nounArticle)}</b></div>` : (isNoun(entry) ? '<div class="small muted">Mạo từ chưa đủ căn cứ để đưa vào câu hỏi kiểm tra.</div>' : '')}<p>${esc(meaning)}</p>${plural}${exampleHtml}${conjugation}${flagHtml}<div class="actions"><button class="btn small" data-anki-speak="${esc(display)}">🔊 Nghe</button><button class="btn small" data-anki-add="${esc(entry.ankiNoteId)}">＋ Thêm vào SRS</button></div></article>`;
  }

  function renderList() {
    const host = $('ankiList');
    if (!host) return;
    const filtered = currentEntries();
    const visible = filtered.slice(0, visibleLimit);
    host.innerHTML = `<div class="small muted mb-8">Đang hiển thị ${visible.length.toLocaleString('vi-VN')}/${filtered.length.toLocaleString('vi-VN')} mục · ${levelFilter === 'all' ? 'mọi cấp độ' : levelFilterLabel(levelFilter)} · ${showDrafts ? 'bao gồm cả mục có cờ cần rà soát.' : 'đã ẩn mục không có nghĩa tiếng Anh.'}</div>` +
      (visible.length ? visible.map(renderEntry).join('') : '<div class="notice">Không tìm thấy từ phù hợp.</div>') +
      (filtered.length > visible.length ? '<button class="btn" id="ankiShowMore">Xem thêm 100 từ</button>' : '');
    host.querySelectorAll('[data-anki-speak]').forEach((button) => button.onclick = () => speak(button.dataset.ankiSpeak));
    host.querySelectorAll('[data-anki-add]').forEach((button) => button.onclick = () => addEntryToSrs(button.dataset.ankiAdd, button));
    const more = $('ankiShowMore');
    if (more) more.onclick = () => { visibleLimit += 100; renderList(); };
  }

  function speak(text) {
    if (!('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'de-DE';
    utterance.rate = 0.88;
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang?.toLowerCase() === 'de-de');
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  function addEntryToSrs(noteId, button) {
    const entry = allEntries().find((item) => String(item.ankiNoteId) === String(noteId));
    const coach = api();
    if (!entry || !coach?.addReview) return;
    const word = entry.german?.display || entry.german?.lemma;
    coach.addReview({
      id: `anki-${entry.ankiNoteId}-meaning`,
      type: 'vocabulary',
      skillTag: 'wortschatz',
      topicTag: `Anki ${entry.level || 'CEFR'} · Wortschatz`,
      level: entry.level || null,
      prompt: `What does “${word}” mean?`,
      answer: primaryMeaning(entry),
      explanation: `English meaning from the supplied Anki deck. Vietnamese translation is not present in the source. ${firstExample(entry)?.de || ''}`,
      step: 0,
      due: Date.now() + 86_400_000
    });
    coach.saveState();
    button.textContent = 'Đã thêm vào SRS ✓';
    button.disabled = true;
  }

  function getCandidatePool() {
    return allEntries().filter((entry) => hasGermanWord(entry) && hasEnglishMeaning(entry)
      && (levelFilter === 'all' || entry.level === levelFilter)
      && (posFilter === 'all' || (entry.partOfSpeech || []).includes(posFilter)));
  }

  function uniqueDistractors(pool, entry, getValue, answer, count = 3) {
    const values = [...new Set(pool.filter((item) => item.ankiNoteId !== entry.ankiNoteId).map(getValue).filter((value) => value && value !== answer))];
    for (let i = values.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values.slice(0, count);
  }

  function buildQuestion(entry, type, pool) {
    const word = entry.german.display || entry.german.lemma;
    const example = firstExample(entry);
    let answer = '';
    let prompt = '';
    let skillTag = 'wortschatz';
    let explanation = '';
    if (type === 'article') {
      answer = article(entry);
      if (!answer) return null;
      prompt = `Welcher Artikel passt zu „${entry.german.lemma || word}“?`;
      skillTag = 'artikel';
      explanation = `Nguồn Anki xác nhận mạo từ ${answer} qua trường hiển thị và trường giống danh từ. Hãy học danh từ cùng mạo từ.`;
      return { id: `anki-${entry.ankiNoteId}-article`, type, prompt, answer, options: ['der', 'die', 'das'], skillTag, explanation, sourceEntryId: entry.ankiNoteId };
    }
    if (type === 'plural') {
      answer = pluralForm(entry);
      if (!answer) return null;
      prompt = `Welche Pluralform ist in der Quelle für „${word}“ ausdrücklich angegeben?`;
      skillTag = 'plural';
      explanation = 'Dạng số nhiều được lấy từ trường explicit của dữ liệu nguồn; ứng dụng không tự tạo dạng số nhiều.';
      const distractors = uniqueDistractors(pool, entry, (item) => pluralForm(item), answer, 3);
      if (distractors.length < 2) return null;
      return { id: `anki-${entry.ankiNoteId}-plural`, type, prompt, answer, options: [answer, ...distractors], skillTag, explanation, sourceEntryId: entry.ankiNoteId };
    }
    if (type === 'context' && example?.de && entry.german?.lemma) {
      const lemma = entry.german.lemma.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(`(^|[^\\p{L}])(${lemma})(?=$|[^\\p{L}])`, 'iu').exec(example.de);
      if (match) {
        answer = match[2];
        const sentence = example.de.slice(0, match.index) + match[1] + '_____ ' + example.de.slice(match.index + match[0].length).trimStart();
        prompt = `Welches Wort fehlt im Satz?\n${sentence}`;
        const distractors = uniqueDistractors(pool.filter((item) => item.partOfSpeech?.some((p) => (entry.partOfSpeech || []).includes(p))), entry, (item) => item.german?.lemma, answer, 3);
        if (distractors.length >= 2) return { id: `anki-${entry.ankiNoteId}-context`, type, prompt, answer, options: [answer, ...distractors], skillTag, explanation: example.en ? `Example meaning: ${example.en}` : 'Chọn từ đúng theo ngữ cảnh câu mẫu.', sourceEntryId: entry.ankiNoteId };
      }
    }
    if (type === 'word') {
      answer = word;
      const meaning = primaryMeaning(entry);
      prompt = `Which German expression matches “${meaning}”?`;
      explanation = `“${word}” = ${meaning}. Đây là nghĩa tiếng Anh trong Anki; nguồn không có bản dịch tiếng Việt.`;
      const distractors = uniqueDistractors(pool.filter((item) => item.partOfSpeech?.some((p) => (entry.partOfSpeech || []).includes(p))), entry, (item) => item.german?.display, answer, 3);
      if (distractors.length < 2) return null;
      return { id: `anki-${entry.ankiNoteId}-word`, type, prompt, answer, options: [answer, ...distractors], skillTag, explanation, sourceEntryId: entry.ankiNoteId };
    }
    answer = primaryMeaning(entry);
    prompt = `What does “${word}” mean?`;
    explanation = `English gloss from the source: ${answer}. ${example?.en || ''}`;
    const distractors = uniqueDistractors(pool.filter((item) => item.partOfSpeech?.some((p) => (entry.partOfSpeech || []).includes(p))), entry, primaryMeaning, answer, 3);
    if (distractors.length < 2) return null;
    return { id: `anki-${entry.ankiNoteId}-meaning`, type: 'meaning', prompt, answer, options: [answer, ...distractors], skillTag, explanation, sourceEntryId: entry.ankiNoteId };
  }

  function shuffle(values) {
    const copy = [...values];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function prepareQuestionOptions(question) {
    const options = shuffle([...new Set(question.options)]);
    return { ...question, options, answerIndex: options.indexOf(question.answer) };
  }

  function createSession() {
    const pool = getCandidatePool();
    const sampled = shuffle(pool).slice(0, 100);
    const queue = [];
    const types = ['meaning', 'word', 'context', 'article', 'meaning', 'word', 'context', 'plural', 'meaning', 'word'];
    for (let i = 0; i < types.length && queue.length < 10; i += 1) {
      const type = types[i];
      let question = null;
      for (const entry of sampled) {
        if (queue.some((item) => item.sourceEntryId === entry.ankiNoteId)) continue;
        question = buildQuestion(entry, type, pool);
        if (question) break;
      }
      if (!question) {
        for (const entry of sampled) {
          if (queue.some((item) => item.sourceEntryId === entry.ankiNoteId)) continue;
          question = buildQuestion(entry, 'meaning', pool) || buildQuestion(entry, 'word', pool);
          if (question) break;
        }
      }
      if (question) queue.push(prepareQuestionOptions(question));
    }
    return { queue, index: 0, answers: {}, score: 0, startedAt: Date.now(), done: false };
  }

  function renderPractice() {
    const host = $('ankiPractice');
    if (!host) return;
    const s = state();
    const session = s?.ankiSession;
    if (!session || !Array.isArray(session.queue) || !session.queue.length) {
      host.innerHTML = '<div class="wordcard"><b>Luyện từ vựng 10 câu · A1–B2+</b><p class="small muted">Câu hỏi được trộn giữa nghĩa, nhận diện từ, ngữ cảnh và mạo từ/số nhiều khi nguồn có dữ liệu xác nhận. Không lặp một thẻ trong cùng phiên.</p><button class="btn primary" id="ankiBegin">Bắt đầu luyện →</button></div>';
      $('ankiBegin').onclick = () => { const coach = api(); if (!coach) return; const fresh = createSession(); if (fresh.queue.length < 5) { host.innerHTML = '<div class="notice">Kho từ vựng chưa đủ dữ liệu để tạo phiên luyện đa dạng.</div>'; return; } coach.getState().ankiSession = fresh; coach.saveState(); renderPractice(); };
      return;
    }
    if (session.done) {
      const total = session.queue.length;
      host.innerHTML = `<div class="feedback ${session.score / total >= .7 ? 'good' : 'unknown'}"><h3>Hoàn thành phiên Anki · A1–B2+</h3><p><b>${session.score}/${total}</b> câu đúng (${Math.round(session.score / total * 100)}%).</p><p>Các câu sai hoặc chọn “Không biết” đã được thêm vào SRS để ôn lại.</p><button class="btn primary" id="ankiAgain">Luyện phiên mới →</button></div>`;
      $('ankiAgain').onclick = () => { api().getState().ankiSession = null; api().saveState(); renderPractice(); };
      return;
    }
    const index = Math.max(0, Math.min(session.queue.length - 1, Number(session.index) || 0));
    const question = session.queue[index];
    const chosen = session.answers[index];
    const answered = chosen !== undefined;
    host.innerHTML = `<div class="row"><span class="pill">Anki ${levelFilter === 'all' ? 'A1–B2+' : levelFilter} · ${index + 1}/${session.queue.length}</span><span class="small muted">${esc(question.type)}</span></div><div class="progress"><i style="width:${((index + 1) / session.queue.length) * 100}%"></i></div><div class="wordcard"><h3>${esc(question.prompt)}</h3><div class="options mt-8">${question.options.map((option, i) => `<button class="option ${answered && i === question.answerIndex ? 'correct' : ''} ${answered && chosen === i && chosen !== question.answerIndex ? 'wrong' : ''}" data-anki-answer="${i}" ${answered ? 'disabled' : ''}>${i + 1}. ${esc(option)}</button>`).join('')}<button class="option" data-anki-answer="-1" ${answered ? 'disabled' : ''}>? Không biết</button></div>${answered ? `<div class="feedback ${chosen === question.answerIndex ? 'good' : 'bad'}" aria-live="polite"><b>${chosen === question.answerIndex ? 'Chính xác!' : 'Chưa đúng.'}</b><p>Đáp án: <b>${esc(question.answer)}</b></p><p>${esc(question.explanation)}</p></div><button class="btn primary mt-8" id="ankiNext">${index === session.queue.length - 1 ? 'Xem kết quả' : 'Câu tiếp theo →'}</button>` : ''}</div>`;
    host.querySelectorAll('[data-anki-answer]').forEach((button) => button.onclick = () => {
      if (session.answers[index] !== undefined) return;
      const choice = Number(button.dataset.ankiAnswer);
      session.answers[index] = choice;
      const correct = choice === question.answerIndex;
      if (correct) session.score += 1;
      const coach = api();
      if (correct) coach?.recordSkillResult?.(question.skillTag, true);
      else coach?.addMistake?.(question.id, question.prompt, question.answer, question.explanation, 'vocabulary', question.skillTag);
      coach?.saveState?.();
      renderPractice();
    });
    const next = $('ankiNext');
    if (next) next.onclick = () => {
      if (index >= session.queue.length - 1) session.done = true;
      else session.index = index + 1;
      api()?.saveState?.();
      renderPractice();
    };
  }

  async function renderAnkiPage() {
    const list = $('ankiList');
    if (!list) return;
    if (!dataset) {
      list.innerHTML = '<div class="notice">Đang tải toàn bộ 5.009 mục Anki A1–B2+…</div>';
      try { await loadDataset(); renderSummary(); renderList(); renderPractice(); }
      catch (error) { list.innerHTML = `<div class="notice">${esc(error.message)}</div>`; }
      return;
    }
    renderSummary();
    renderList();
    renderPractice();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const search = $('ankiSearch');
    const pos = $('ankiPosFilter');
    const drafts = $('ankiShowDrafts');
    const level = $('ankiLevelFilter');
    const practiceStart = $('ankiPracticeStart');
    if (search) search.addEventListener('input', () => { searchText = search.value.trim().toLocaleLowerCase(); visibleLimit = 100; renderList(); });
    if (pos) pos.addEventListener('change', () => { posFilter = pos.value; visibleLimit = 100; renderList(); });
    if (drafts) drafts.addEventListener('change', () => { showDrafts = drafts.checked; visibleLimit = 100; renderList(); });
    if (level) level.addEventListener('change', () => { levelFilter = level.value; visibleLimit = 100; renderList(); });
    if (practiceStart) practiceStart.addEventListener('click', () => window.startAnkiSession());
  });

  document.addEventListener('keydown', (event) => {
    if (!['1', '2', '3', '4'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
    const page = $('vocabularyPage');
    if (!page || page.classList.contains('hide')) return;
    const options = [...page.querySelectorAll('[data-anki-answer]:not(:disabled)')];
    options[Number(event.key) - 1]?.click();
  });

  window.renderAnkiPage = renderAnkiPage;
  window.startAnkiSession = () => { const coach = api(); if (!coach) return; coach.getState().ankiSession = createSession(); coach.saveState(); renderPractice(); };
})();