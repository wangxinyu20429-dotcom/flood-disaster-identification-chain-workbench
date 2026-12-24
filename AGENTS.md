# Research development instructions

- This repository is at the initialization stage. Do not claim that models, datasets, expert reviews, experiments or improvements exist until their artifacts and evidence are present.
- Preserve provenance: record document identifiers, source locations, evidence excerpts, timestamps, data versions, model configuration and rule versions.
- Keep observed event facts, conditional domain knowledge, missing-link candidates and future-path candidates distinct.
- Online geographical context belongs before chain identification. Proximity alone does not establish physical connectivity, functional dependency or causation.
- Keep unknown, not mentioned, explicitly absent and conflicting evidence distinct. Allow empty or unresolved results.
- Do not turn an unreviewed model-generated explanation into expert knowledge. Record actual expert participation accurately.
- Keep materials from the same flood event together in evaluation splits. Do not tune prompts, rules or retrieval using held-out test answers.
- Preserve C0–C3 as proposed comparisons; implementations and validation criteria will be defined through development. Use the same information access and report actual costs where required.
- Never commit API keys, private raw corpora, database backups or model weights. Use source indexes and local data paths.
- Add dependencies only when a concrete module needs them. Run focused checks appropriate to actual changes.
