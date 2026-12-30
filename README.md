# NoiseBisect

Catch AI regressions before your users do.

[![The site searches 30 commits, names the guilty one with 95% confidence and shows the tested fix](docs/demo.webp)](https://noisebisect.vercel.app)

*Replay of a finished bisect, sped up. The scores come from real eval runs. The dots scattered around
each commit on the first screen are illustrative. Try it: [noisebisect.vercel.app](https://noisebisect.vercel.app)*

AI agents score differently every time you run their tests. A real drop in quality can hide in that
noise, and one unlucky run sends `git bisect` to the wrong commit. NoiseBisect does three things:

1. **Predict:** a small model scores the risk of a prompt, tool or config change before anything runs.
2. **Bisect:** if quality still drops, it finds the guilty commit, repeating eval runs only where it is unsure.
3. **Fix:** a bot explains the change and proposes a fix. It recommends the fix only if real eval runs confirm it.

## Results

All numbers except the real-commit row come from real eval runs of the demo agent (`llama3.2` running
locally, 44 test cases). The real commits were labeled by hand.

| What | Result |
|---|---|
| Score just before the hidden regression | 73.6% ± 3.4 (8 runs) |
| Score at the hidden regression | 66.2% ± 6.9 (8 runs) |
| Drop | 7.4 points, p = 0.013 |
| Risk model, on kinds of change it never saw | ROC-AUC 0.63, PR-AUC 0.31 (guessing: 0.50 and 0.16) |
| Risk model, on 35 real commits from 7 other projects | ROC-AUC 0.42, PR-AUC 0.44 (guessing: 0.50 and 0.17) |
| Fix proposed by the bot for the regression | +62 points on 8 related cases, p = 0.004 (5 runs each) |

Finding the guilty commit among 29 candidates, 500 simulated bisects per method:

| Method | Correct | Eval runs used |
|---|---|---|
| `git bisect`, 1 run per commit | 41.2% | 6.8 |
| NoiseBisect | 68.4% | 23.9 |
| NoiseBisect with risk scores as a head start | 66.4% | 23.4 |
| Every commit 20 times | 98.0% | 600 |

What these numbers say:

- NoiseBisect finds the commit more often than `git bisect`, but costs about 3.5 times as many runs.
- Most of its misses are not wrong answers. In 103 of 500 trials it stopped and reported that the drop
  could be noise. When it did name a commit, it was right 86% of the time (342 of 397), a little below
  the 90% confidence it aims for.
- The risk scores did not help the bisect. The model gave the guilty commit a risk of only 12%.
- The risk model is weak. It learned from 93 changes, of which 15 were regressions. See
  [MODEL_CARD.md](MODEL_CARD.md).
- On real commits the model did not rank regressions better than guessing. It put the two that removed
  large blocks of a prompt at the top, and scored the other four under 9%. With only 6
  regressions in the set, the true value is very uncertain.
- The fix was tested only on the 8 cases closest to the changed tool, not on all 44.

## How the bisect works

1. **Noise check.** Run the good and the bad commit 8 times each. An exact permutation test asks how
   often random relabelling would give a gap this large. If the gap could be chance, stop.
2. **Pick a commit.** Keep a probability of guilt for every commit, and test the one that splits it in half.
3. **Judge it.** A sequential test (SPRT) repeats runs until the commit is clearly good or clearly bad,
   with a limit of 12 runs.
4. **Update.** Shift the probabilities, but trust each verdict only 90%, so one wrong verdict can be
   undone. Stop when one commit reaches 90%.

## Architecture

```mermaid
flowchart TD
    web["Website (Next.js, port 3000)"] -->|"REST and WebSocket"| api["API (FastAPI, port 8000)"]
    cli["Command line"] --> risk
    cli --> engine
    cli --> bot
    action["GitHub Action"] --> risk["Risk model"]
    api --> risk
    api --> engine["Bisect engine"]
    api --> store[("SQLite: jobs and reviews")]
    bot["Bot: explain, fix, verify"] --> risk
    bot --> evals
    engine --> evals["Eval runner"]
    evals --> cache[("Result cache: disk, Redis")]
    evals --> llm["Ollama"]
    bot --> llm
```

## How it differs

| Kind of tool | What it does | What NoiseBisect adds |
|---|---|---|
| `git bisect` | Trusts one pass or fail per commit | Measures the noise and repeats runs when unsure |
| Eval tools in CI, such as promptfoo | Run your test cases and report the scores | Searches the history for the commit behind a drop |
| AI code reviewers | Comment on a change after reading it | Recommends a fix only after real eval runs confirm it |

## Try it

### With Docker

You need Docker and [Ollama](https://ollama.com), and several GB of free disk space.

```bash
ollama pull llama3.2
docker compose up --build    # site on http://localhost:3000
```

Ollama runs on your computer, not in a container. On Linux, start it with `OLLAMA_HOST=0.0.0.0` so
that the containers can reach it, and block port 11434 from outside: Ollama has no login.

### Without Docker

You need Python 3.12, [uv](https://docs.astral.sh/uv/), Node 24 and [Ollama](https://ollama.com).

```bash
uv sync
ollama pull llama3.2
uv run python demo-agent/scripts/make_history.py   # builds the 30-commit demo history
uv run noisebisect serve                           # API on http://127.0.0.1:8000
cd web && npm ci && npm run dev                    # in a second terminal: site on http://localhost:3000
```

The first live bisect can take hours on a small GPU, because every eval run is real. Finished runs
are cached. To see a finished one right away, open http://localhost:3000/bisect?job=replay. The replay
needs only the site, not Ollama or the API.

| Command | What it does |
|---|---|
| `noisebisect noise` | Measure how much the score moves at one commit |
| `noisebisect bisect --good SHA --bad SHA` | Find the guilty commit |
| `noisebisect record JOB_ID` | Save a finished bisect for the site's replay |
| `noisebisect review --commit SHA` | Explain a commit and look for a verified fix |
| `noisebisect guard --base SHA` | Score the changes in a pull request |
| `noisebisect dataset build`, then `train` | Label changes with real evals and train the risk model |
| `noisebisect bench` | Compare with plain `git bisect` |

`.github/workflows/noisebisect-guard.yml` posts the risk score as a comment on pull requests.

### Put the site online

The site can run without the API and Ollama. It then shows the saved results in `web/public/demo`,
replays the bisect, and answers chat questions with a model hosted by [Groq](https://groq.com).
Live bisects still need your own computer. No published number comes from the Groq model.

On [Vercel](https://vercel.com), import the repository and set:

- **Root Directory:** `web`
- **Environment variable:** `GROQ_API_KEY`, a key from https://console.groq.com/keys. Without it, only the chat is off.

All visitors share the limits of your Groq account. Each visitor gets about 10 questions a day.

## Limitations

- One demo agent and one small local model. Nothing here shows that it works on other agents.
- The risk model is a proof of concept, trained on 93 synthetic changes to one agent.
  It showed no overall skill on [35 real commits](data/real/README.md). Those labels are manual
  judgments, not eval results, and the commits were picked by hand.
- The benchmark simulates bisects by resampling 4 real runs per commit, so it understates the true noise.
- Text similarity is word overlap, not meaning.
- The API has no login. It listens on localhost only and runs one bisect at a time.

## Development

```bash
uv run pytest && uv run ruff check . && uv run mypy
cd web && npm test && npm run build
```
