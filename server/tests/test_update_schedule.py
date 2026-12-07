import subprocess
from pathlib import Path

import pytest

from tools.update_schedule import activate


def test_switch_only_after_readiness_and_restore_on_failure(tmp_path: Path) -> None:
    current = tmp_path / "current"
    current.write_text("old\n")
    started: list[str] = []

    def start(version: str) -> None:
        assert current.read_text() == "old\n"
        started.append(version)
        if version == "broken":
            raise subprocess.CalledProcessError(1, "run-demo")

    with pytest.raises(subprocess.CalledProcessError):
        activate(tmp_path, "broken", start)
    assert started == ["broken", "old"]
    assert current.read_text() == "old\n" and not (tmp_path / "pending").exists()
    activate(tmp_path, "ready", start)
    assert current.read_text() == "ready\n" and (tmp_path / "previous").read_text() == "old\n"
