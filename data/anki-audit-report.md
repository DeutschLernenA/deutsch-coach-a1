# German Frequency Deck v2.1 — Full vocabulary import

## Source verification

- Source: `german-frequency-deck-v2.1(1).apkg`
- SHA-256: `9d537e6ed9e386311edde4f88ae362a59aadbcd644d05effbe620135fe1d720e`
- SQLite integrity: `ok`
- ZIP integrity: `OK`
- Notes read: **5,009**
- Anki card records: **10,018**
- Normalized vocabulary records: **5,009**
- Exact duplicate groups by displayed word + part of speech: **0**
- Same-lemma possible collision groups: **21** (43 rows; retained because POS/meaning can differ)

## Complete level coverage

| Source CEFR label | Entries |
|---|---:|
| A1 | 655 |
| A2 | 590 |
| B1 | 1,826 |
| B2+ | 1,938 |
| **Total** | **5,009** |

The source combines B2 and C1 into one `B2+` level. The app preserves this source label and does not claim to distinguish B2 from C1.

## Data quality

- Primary English meaning available: **5,007**
- Missing primary English meaning: **2**
- Vietnamese translation available: **0** (the source contains no Vietnamese translation field)
- Nouns identified: **2,436**
- Missing/ambiguous plural information: **254**
- Article/gender conflicts: **13**
- Ambiguous gender entries: **19**
- Missing or ambiguous singular article: **12**
- Missing IPA: **1**
- Verbs with missing conjugation: **0**
- Candidate records without review flags: **2,896**
- Records carrying one or more review flags: **2,113** (includes the source-level B2+ grouping note)

## App behaviour

- All 5,009 records are shown in the vocabulary library by default.
- CEFR filters: A1, A2, B1 and B2+.
- Part-of-speech filtering, search, IPA, English glosses, German example sentences and source conjugation forms are retained.
- Records with quality flags remain visible; flags explain the issue rather than silently discarding the word.
- General meaning/word practice can use entries with a German form and English definition.
- Article practice only uses articles marked `source-agrees`.
- Plural practice only uses full plural forms explicitly supplied by the source. The 2,178 source plural notations are displayed but are not automatically expanded.
- The six compressed static data chunks are cached by the Service Worker for offline use.

## Provenance policy

The import retains Anki note IDs, frequency rank, CEFR label, part of speech, IPA, English meanings, German example sentences, conjugation data, source plural notation, source article status and original quality flags. The dataset does not invent Vietnamese translations, CEFR refinements, plural expansions or topic labels.
