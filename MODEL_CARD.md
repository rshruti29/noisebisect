# Risk model card

**Status: proof of concept.** Predicts whether a prompt, tool or config change makes an agent worse.

## Data
- 93 mutations of one demo agent, 15 labeled as regressions.
- Labels come from real eval runs with `llama3.2`: 3 runs per mutation on up to 8 related cases, compared with 8 baseline runs. A regression is a drop of at least 5 points with p < 0.05 (one-sided permutation test).

## Results (cross-validated)
| Model | Test on | ROC-AUC | PR-AUC | Precision@10 | Brier |
|---|---|---|---|---|---|
| logistic | unseen mutation type | 0.63 | 0.31 | 0.30 | 0.20 |
| logistic | random folds | 0.79 | 0.36 | 0.40 | 0.12 |
| xgboost | unseen mutation type | 0.30 | 0.15 | 0.00 | 0.16 |
| xgboost | random folds | 0.85 | 0.67 | 0.70 | 0.10 |

PR-AUC by guessing: 0.16. Saved model: `logistic`, chosen by ROC-AUC on unseen mutation types. Because the same scores were used for choosing, its number is slightly optimistic.

## Real changes
35 real changes, 6 labeled as regressions, never used in training: ROC-AUC 0.42, PR-AUC 0.44 (guessing: 0.50 and 0.17). The labels are manual judgments, not eval results, and the commits were picked by hand. See [data/real](data/real/README.md).

## Limitations
- One agent, one small model. Nothing here shows it works on other agents.
- Few examples, so every metric has a wide margin of error.
- Only related eval cases were run. Side effects on other cases were missed.
- Text similarity is word overlap (TF style), not meaning.
