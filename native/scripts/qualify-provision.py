#!/usr/bin/env python3
"""Exercise both DevKit provisioners in an explicitly staged disposable VM."""

import argparse
import json
from pathlib import Path
import shlex
import subprocess

import pexpect


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--key", type=Path, required=True)
    parser.add_argument("--known-hosts", type=Path, required=True)
    parser.add_argument("--distro", choices=("ubuntu", "debian", "fedora"), required=True)
    parser.add_argument("--evidence", type=Path, required=True)
    args = parser.parse_args()
    args.evidence.mkdir(parents=True, exist_ok=True)
    ssh_options = [
        "-p", str(args.port), "-i", str(args.key), "-o", "BatchMode=yes",
        "-o", f"UserKnownHostsFile={args.known_hosts}", "-o", "StrictHostKeyChecking=yes",
        "-o", "ConnectTimeout=7",
    ]
    destination = "devkit@127.0.0.1"

    def log(name, command, stdout, stderr, code):
        root = args.evidence / name
        root.with_suffix(".command").write_text(shlex.join(command) + "\n")
        root.with_suffix(".stdout").write_text(stdout)
        root.with_suffix(".stderr").write_text(stderr)
        root.with_suffix(".exit").write_text(str(code) + "\n")

    def run(name, shell_text, expected=0):
        command = ["ssh", "-T", *ssh_options, destination, shell_text]
        result = subprocess.run(command, capture_output=True, text=True, timeout=180, check=False)
        log(name, command, result.stdout, result.stderr, result.returncode)
        if result.returncode != expected:
            raise RuntimeError(f"{name}: exit {result.returncode}, expected {expected}\n{result.stdout}{result.stderr}")
        return result.stdout.strip()

    def interact(name, app, manifest, answers, expected, manager_prompt=False):
        line = shlex.join([*app, "apply", "--manifest", manifest])
        command = ["ssh", "-tt", *ssh_options, destination, line]
        transcript_path = args.evidence / (name + ".transcript")
        (args.evidence / (name + ".command")).write_text(shlex.join(command) + "\n")
        with transcript_path.open("w") as transcript:
            process = pexpect.spawn(command[0], command[1:], encoding="utf-8", timeout=180)
            process.logfile_read = transcript
            try:
                for answer in answers:
                    process.expect_exact("Type yes to approve:")
                    process.sendline(answer)
                for _ in range(2):
                    if not manager_prompt:
                        break
                    match = process.expect([r"(?i)(Do you want to continue\?|Is this ok)[^\r\n]*", pexpect.EOF])
                    if match != 0:
                        break
                    process.sendline("y")
                if process.isalive():
                    process.expect(pexpect.EOF)
                process.close()
            finally:
                if process.isalive():
                    process.close(force=True)
        code = process.exitstatus
        (args.evidence / (name + ".exit")).write_text(str(code) + "\n")
        text = transcript_path.read_text()
        if code != 0 or f"Apply status: {expected}" not in text:
            raise RuntimeError(f"{name}: exit {code}, expected {expected}\n{text}")

    guard = (
        f'test "$(hostname)" = devkit-provision-{args.distro} && '
        f'test "$(id -u)" != 0 && test "$(systemd-detect-virt --vm)" = kvm && '
        f'. /etc/os-release && test "$ID" = {args.distro} && printf "%s %s " "$ID" "$VERSION_ID" && uname -m'
    )
    print("Guest", run("guest", guard), flush=True)
    dotfiles = "for file in .bashrc .profile .gitconfig .tmux.conf; do [ ! -f \"$file\" ] || sha256sum \"$file\"; done"
    journal = "if test -f .devkit/install-report.jsonl; then cat .devkit/install-report.jsonl; fi"
    homes = run("config-before", dotfiles)

    for name, app, package in (
        ("native", ["./devkit-linux-amd64"], "jq"),
        ("typescript", ["./node", "./devkit.mjs"], "tree"),
    ):
        manifest = f"{args.distro}-{package}.json"
        selection = ["--manifest", manifest]
        before = run(f"{name}-journal-before", journal)
        run(f"{name}-absent", "command -v " + package, expected=1)
        exported = json.loads(run(f"{name}-validate", shlex.join([*app, "validate", *selection, "--json"])))
        if not exported["valid"]:
            raise RuntimeError("Manifest validation failed")
        dry = json.loads(run(f"{name}-dry-run", shlex.join([*app, "apply", *selection, "--dry-run", "--json"])))
        if dry["status"] != "preview" or not any(row["package"].split(":")[0] == package for row in dry["changes"]):
            raise RuntimeError(f"Expected an approved preview candidate for {package}")
        run(f"{name}-no-terminal", shlex.join([*app, "apply", *selection]), expected=4 if name == "native" else 1)
        interact(f"{name}-decline", app, manifest, ["no"], "declined")
        interact(f"{name}-decline-elevation", app, manifest, ["yes", "no"], "declined")
        if run(f"{name}-journal-before-approval", journal) != before:
            raise RuntimeError("A declined or dry-run transaction touched the journal")
        run(f"{name}-still-absent", "command -v " + package, expected=1)
        interact(f"{name}-approved", app, manifest, ["yes", "yes"], "completed", manager_prompt=True)
        checks = json.loads(run(f"{name}-verify", shlex.join([*app, "verify", *selection, "--json"])))
        if not any(row["id"] == package and row["status"] == "verified" for row in checks):
            raise RuntimeError(f"Package is not verified: {package}")
        after = run(f"{name}-journal-after", journal)
        entries = [json.loads(line) for line in after.splitlines()]
        if len(entries) != len(before.splitlines()) + 2 or [row["state"] for row in entries[-2:]] != ["started", "completed"]:
            raise RuntimeError("Expected one started and one completed journal record")
        repeat = run(f"{name}-repeat", shlex.join([*app, "apply", *selection]))
        if "Apply status: unchanged" not in repeat or run(f"{name}-journal-repeat", journal) != after:
            raise RuntimeError("Repeat apply changed the journal or attempted installation")
        print(f"PASS {name}: signed manager preview, no-terminal denial, two approvals, verification, repeat", flush=True)

    if run("config-after", dotfiles) != homes:
        raise RuntimeError("Guest configuration fixture changed")
    modes = run("journal-mode", "stat -c '%a' .devkit .devkit/install-report.jsonl; test ! -e .devkit/apply.lock")
    if modes.splitlines() != ["700", "600"]:
        raise RuntimeError("Unexpected state or report permissions")
    print("PASS unchanged dotfiles and shared private journal", flush=True)


if __name__ == "__main__":
    main()
