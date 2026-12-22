# NoiseBisect

Catch AI regressions before your users do.

AI agents score differently every time you run their tests. A real drop in quality can hide in that
noise, and one unlucky run sends `git bisect` to the wrong commit. NoiseBisect does three things:

1. **Predict:** a small model scores the risk of a prompt, tool or config change before anything runs.
2. **Bisect:** if quality still drops, it finds the guilty commit, repeating eval runs only where it is unsure.
3. **Fix:** a bot explains the change and proposes a fix. It recommends the fix only if real eval runs confirm it.

## Results

All numbers come from real eval runs of the demo agent (`llama3.2` running locally, 44 test cases).

| What | Result |
|---|---|
| Score just before the hidden regression | 73.6% ± 3.4 (8 runs) |
| Score at the hidden regression | 66.2% ± 6.9 (8 runs) |
| Drop | 7.4 points, p = 0.013 |
| Bisect accuracy and cost against `git bisect` | not yet measured |
| Risk model | not yet measured |
| Verified fix for the regression | not yet measured |

## How the bisect works

1. **Noise check.** Run the good and the bad commit 8 times each. An exact permutation test asks how
   often random relabelling would give a gap this large. If the gap could be chance, stop.
2. **Pick a commit.** Keep a probability of guilt for every commit, and test the one that splits it in half.
3. **Judge it.** A sequential test (SPRT) repeats runs until the commit is clearly good or clearly bad,
   with a limit of 12 runs.
4. **Update.** Shift the probabilities, but trust each verdict only 90%, so one wrong verdict can be
   undone. Stop when one commit reaches 90%.

## Try it

You need Python 3.12, [uv](https://docs.astral.sh/uv/), Node 24 and [Ollama](https://ollama.com).

```bash
uv sync
ollama pull llama3.2
uv run python demo-agent/scripts/make_history.py   # builds the 30-commit demo history
uv run noisebisect serve                           # API on http://127.0.0.1:8000
cd web && npm ci && npm run dev                    # in a second terminal: site on http://localhost:3000
```

The first live bisect can take hours on a small GPU, because every eval run is real. Finished runs
are cached.

| Command | What it does |
|---|---|
| `noisebisect noise` | Measure how much the score moves at one commit |
| `noisebisect bisect --good SHA --bad SHA` | Find the guilty commit |
| `noisebisect review --commit SHA` | Explain a commit and look for a verified fix |
| `noisebisect guard --base SHA` | Score the changes in a pull request |
| `noisebisect dataset build`, then `train` | Label changes with real evals and train the risk model |
| `noisebisect bench` | Compare with plain `git bisect` |

`.github/workflows/noisebisect-guard.yml` posts the risk score as a comment on pull requests.

## Limitations

- One demo agent and one small local model. Nothing here shows that it works on other agents.
- The risk model is a proof of concept, built for about 90 labeled changes.
- The benchmark simulates bisects by resampling 4 real runs per commit, so it understates the true noise.
- Text similarity is word overlap, not meaning.
- The API has no login. It listens on localhost only and runs one bisect at a time.

## Development

```bash
uv run pytest && uv run ruff check . && uv run mypy
cd web && npm test && npm run build
```
