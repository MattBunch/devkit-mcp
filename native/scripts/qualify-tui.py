"""Exercise the standalone TUI with a Linux pseudo-terminal and no approval input."""

import os
import pty
import select
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def frame(fd, marker="› "):
    result = bytearray()
    deadline = time.monotonic() + 15
    while not result.endswith(marker.encode()):
        left = deadline - time.monotonic()
        if left <= 0 or not select.select([fd], [], [], left)[0]:
            raise RuntimeError(f"terminal did not reach prompt: {result!r}")
        chunk = os.read(fd, 4096)
        if not chunk or len(result) > 65536:
            raise RuntimeError("unexpected terminal output")
        result.extend(chunk)
    screen = result.decode().replace("\r", "").replace("\033[H\033[2J", "")
    print(screen, end="", flush=True)
    return screen


def check(command, home):
    master, slave = pty.openpty()
    env = dict(HOME=home, TERM="xterm", PATH="/usr/bin:/bin", LANG="C.UTF-8")
    if command[0] == "podman":
        # Rootless Podman needs the host runtime directory and image storage.
        env = dict(os.environ, TERM="xterm")
    with subprocess.Popen(
        [*command, "tui", "--profile", "custom", "--dry-run"],
        env=env, stdin=slave, stdout=slave, stderr=slave,
    ) as process:
        os.close(slave)
        try:
            def send(command):
                os.write(master, (command + "\n").encode())

            initial = frame(master)
            if "DRY RUN" not in initial or "OVERVIEW" not in initial:
                raise RuntimeError("expected overview in preview-only mode")
            for command, expected in [
                ("p", "PROFILES"), ("s", "PACKAGES"), ("n", "Page 2/"),
                ("b", "Page 1/"), ("/git-lfs", "git-lfs"),
                ("?1", "Requires  git"), ("1", "2 selected"),
                ("/git", "git"), ("1", "1 selected"), ("r", "PLAN"),
            ]:
                send(command)
                screen = frame(master)
                if expected not in screen:
                    raise RuntimeError(f"{command!r} did not show {expected!r}")
            if "eligible" in initial and "excluded-dependency" not in screen:
                raise RuntimeError("missing dependency warning")
            send("apply")
            message = frame(master)
            if "Installation disabled" not in message and "Installation is unavailable" not in message:
                raise RuntimeError("unexpected installation path")
            send("verify")
            report = frame(master, "Press Enter to return. ")
            if "blocked" not in report or "verify finished (exit 4)" not in report:
                raise RuntimeError("expected blocked verification")
            send("")
            frame(master)
            send("q")
            if process.wait(timeout=5) != 0 or (Path(home) / ".devkit").exists():
                raise RuntimeError("unexpected exit or journal")
        finally:
            if process.poll() is None:
                process.kill()
            os.close(master)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        check(sys.argv[1:], directory)
    print("PASS interactive navigation, dependencies and installation guard")
