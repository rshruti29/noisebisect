"""Permutation test against hand-computed answers."""

import pytest

from noisebisect.bisect.noise import permutation_pvalue


def test_fully_separated_samples() -> None:
    # Only 1 of C(6,3)=20 relabelings puts all high scores in "good".
    assert permutation_pvalue([4, 5, 6], [1, 2, 3]) == pytest.approx(1 / 20)


def test_identical_samples_give_p_one() -> None:
    assert permutation_pvalue([0.7, 0.7], [0.7, 0.7]) == 1.0


def test_reversed_direction_is_not_significant() -> None:
    # good is LOWER than bad: every relabeling has a gap >= observed (the minimum).
    assert permutation_pvalue([1, 2, 3], [4, 5, 6]) == 1.0


def test_partial_overlap() -> None:
    # good={3,4}, bad={1,2}: gaps over the 6 splits of {1,2,3,4} are 2,1,0,0,-1,-2 -> 1/6 >= 2.
    assert permutation_pvalue([3, 4], [1, 2]) == pytest.approx(1 / 6)


def test_rejects_empty() -> None:
    with pytest.raises(ValueError):
        permutation_pvalue([], [1.0])
