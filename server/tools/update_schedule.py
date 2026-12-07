"""Обновление расписания работающего Docker-сайта из ЦУГАЭТ или сохранённой пары архивов."""

import argparse
import fcntl
import os
import subprocess
import sys
from collections.abc import Callable
from datetime import date, datetime, timedelta
from pathlib import Path
from tempfile import mkdtemp
from zoneinfo import ZoneInfo

from app.adapters.otp.release import verify_release
from app.adapters.otp.schedule import load_release_schedule

ROOT = Path(__file__).resolve().parents[2]


def _save(store: Path, name: str, version: str) -> None:
    temporary = store / f".{name}.new"
    temporary.write_text(f"{version}\n", encoding="ascii")
    temporary.replace(store / name)


def activate(store: Path, version: str, start: Callable[[str], None]) -> None:
    current = (store / "current").read_text(encoding="ascii").strip()
    if current == version:
        start(version)
        return
    _save(store, "pending", version)
    try:
        start(version)
        _save(store, "previous", current)
        _save(store, "current", version)
    except (OSError, ValueError, subprocess.SubprocessError, KeyboardInterrupt):
        start(current)
        (store / "pending").unlink()
        raise
    (store / "pending").unlink()


def _tool(module: str, *args: str | Path, stdout: int | None = None) -> None:
    subprocess.run(  # noqa: S603 — локальные модули, без shell
        [sys.executable, "-m", f"tools.{module}", *args],
        cwd=ROOT / "server",
        check=True,
        stdout=stdout,
    )


def update(store: Path, end: date, archives: list[Path] | None, rollback: bool) -> None:
    today = datetime.now(ZoneInfo("Asia/Novosibirsk")).date()
    if not rollback and end < today:
        raise ValueError("Последний день расписания уже прошёл")
    current = (store / "current").read_text(encoding="ascii").strip()

    def start(version: str) -> None:
        subprocess.run(  # noqa: S603 — штатный запуск проверяет API и версии обоих фидов
            ["bash", ROOT / "scripts/run-demo.sh", "--no-build"],  # noqa: S607
            env=os.environ | {"GOPOINT_RT_DIR": str(store), "GOPOINT_RT_VERSION": version},
            check=True,
        )

    if (store / "pending").exists():
        # После сбоя за время простоя старый календарь мог истечь.
        # В этом случае можно сразу установить новый действующий комплект.
        manifest = verify_release(store / "releases" / current)
        if manifest.service_start <= today <= manifest.service_end:
            start(current)
            (store / "pending").unlink()
    if rollback:
        activate(store, (store / "previous").read_text(encoding="ascii").strip(), start)
        return

    work = Path(mkdtemp(prefix=f"update-{today}-", dir=store))
    print(f"Архив и отчёт обновления: {work}", flush=True)
    if archives:
        metadata, archive = archives
    else:
        metadata, archive = work / "metadata", work / "archive"
        _tool("inventory_schedule", "--capture", "--output", metadata)
        _tool("capture_schedule", "--metadata", metadata, "--output", archive)
    schedule = work / "schedule"
    _tool(
        "audit_city_schedule",
        "--metadata",
        metadata,
        "--archive",
        archive,
        "--stop-reviews",
        ROOT / "data/tsugaet/stop-reviews-2026-11-24.json",
        "--estimated-stop-reviews",
        ROOT / "data/tsugaet/stop-estimates-2026-11-29.json",
        "--output",
        schedule,
        "--service-start",
        today.isoformat(),
        "--service-end",
        end.isoformat(),
    )
    log = work / "build.log"
    with log.open("w") as output:
        _tool(
            "build_otp_artifacts",
            "prepare",
            "--store",
            store,
            "--osm",
            ROOT / "data/otp/novosibirsk.osm.pbf",
            "--schedule",
            schedule,
            stdout=output.fileno(),
        )
    release = Path(log.read_text().splitlines()[-1])
    snapshot = load_release_schedule(release)
    if not snapshot.complete_coverage:
        raise ValueError(f"Расписание неполное. Проверьте {schedule / 'coverage.json'}")
    activate(store, snapshot.version, start)
    print(f"Подключено расписание до {end}, версия {snapshot.version}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--capture", action="store_true", help="получить актуальные данные ЦУГАЭТ")
    source.add_argument("--archives", nargs=2, type=Path, metavar=("METADATA", "ARCHIVE"))
    source.add_argument("--rollback", action="store_true", help="вернуть предыдущий комплект")
    parser.add_argument("--service-end", type=date.fromisoformat)
    args = parser.parse_args()
    store = Path(os.environ.get("GOPOINT_RT_DIR", ROOT / "data/otp/demo")).resolve()
    today = datetime.now(ZoneInfo("Asia/Novosibirsk")).date()
    try:
        with (store / ".update.lock").open("a+b") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            update(
                store,
                args.service_end or today + timedelta(days=13),
                [path.resolve() for path in args.archives] if args.archives else None,
                args.rollback,
            )
    except BlockingIOError:
        parser.exit(1, "Обновление уже выполняется.\n")
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"Не удалось обновить расписание: {exc}\n")


if __name__ == "__main__":
    main()
