# Phase 1 — Data architecture

## Lesson schema v2
Newly authored lessons use `schemaVersion: 2` and explicit German, Vietnamese and English fields. The JSON Schema contract is `data/schema/lesson-v2.schema.json`.

## Backward compatibility
Existing v1 lessons remain supported without rewriting the legacy files. `normalizeLesson()` adapts v2 records to the current renderer's internal view model. Existing v1 tuple data is not mutated.

## Batch loading
`data/content-manifest.json` declares `lessonBatches`. The loader fetches all declared lesson arrays in parallel, concatenates them after the legacy A1 array, normalizes records and rejects duplicate lesson IDs. New batches must be appended to the manifest; do not insert records into the legacy arrays.

## Stable lesson identity and storage v7
`lesson.id` is the durable identity. Storage v7 writes `completedLessonIds` and `activeLessonId`, while retaining numeric `completed` and `lessonIndex` fields as compatibility projections for the existing UI and older exports. On load, IDs are reconciled against the loaded catalogue. New batches must use globally unique IDs and must not reuse existing IDs.

## Safety constraints
- Do not delete or rename existing lesson IDs.
- Do not reorder legacy lesson arrays.
- Do not merge or deploy without review.
- Keep the existing `deutschCoach90` key.
