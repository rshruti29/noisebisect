"""`noisebisect` command-line entry point. Commands are added phase by phase."""

import typer

from noisebisect import __version__

app = typer.Typer(help="NoiseBisect: catch AI regressions before your users do.")


@app.callback()
def main() -> None:
    """Keeps `noisebisect <command>` as a command group (Typer collapses single commands)."""


@app.command()
def version() -> None:
    """Print the installed NoiseBisect version."""
    typer.echo(__version__)


if __name__ == "__main__":
    app()
