"""Global LLM budget: stops eval runs once the call or dollar cap is used up."""

import threading


class BudgetExceeded(RuntimeError):
    """Raised when a new run would start after the budget is spent."""


class Budget:
    """Thread-safe counter of LLM calls and dollars across all eval runs."""

    def __init__(self, max_calls: int, max_usd: float) -> None:
        self.max_calls = max_calls
        self.max_usd = max_usd
        self.calls = 0
        self.usd = 0.0
        self._lock = threading.Lock()

    def remaining_calls(self) -> int:
        """Calls left; raises BudgetExceeded if nothing is left."""
        with self._lock:
            if self.calls >= self.max_calls or self.usd > self.max_usd:
                raise BudgetExceeded(
                    f"budget spent: {self.calls}/{self.max_calls} calls, "
                    f"${self.usd:.4f}/${self.max_usd:.2f}"
                )
            return self.max_calls - self.calls

    def add(self, calls: int, usd: float) -> None:
        """Record what a finished run used."""
        with self._lock:
            self.calls += calls
            self.usd += usd
