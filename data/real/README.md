# Real changes

35 real commits from 7 public agent repos, used only to test the risk model, never to train it.

- `changes.jsonl`: one changed file per commit, with its full text before and after.
- `suggested_label`: a first judgment from the diff and from later commits, such as a revert or a repair.
  1 means the change probably made the agent worse. No evals were run, and most reverts do not say why.
- `label`: empty until a person has checked the suggestion. Rows without a label are never scored.

The commits were picked by hand to include known reverts, so the share of regressions here
says nothing about how common regressions are.

The text in `changes.jsonl` belongs to the original projects and is copied unmodified, apart from line
endings. Each row links to its commit. The license texts are in [`licenses/`](licenses).
