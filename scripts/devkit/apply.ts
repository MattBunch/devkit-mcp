import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import {
  resolve,
  type Plan,
  type Platform,
  type Selection,
} from "@devkit/core";
import { detect, inspect, verify } from "./local.ts";
import { stateDirectoryName } from "./devkit.constants.ts";
import { withInstallJournal } from "./install-journal.ts";
import {
  controlledCommand,
  parseTransactionPreview,
  transaction,
  trustedSystemCommand,
} from "./transaction.ts";

async function approve(message: string) {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stderr,
    terminal: true,
  });
  try {
    return (
      (await terminal.question(message + " Type yes to approve: ")) === "yes"
    );
  } finally {
    terminal.close();
  }
}

export async function apply(
  plan: Plan,
  selection: Selection,
  options: {
    dryRun: boolean;
    json: boolean;
    detect: () => Platform;
  } = { dryRun: false, json: false, detect: () => detect(false) },
) {
  if (plan.compatibility !== "eligible") {
    throw new Error("This platform is planning-only or unsupported.");
  }
  if (
    plan.items.some(
      (item) =>
        item.strategy === "native" &&
        (item.state === "unknown" || item.state === "mismatch"),
    )
  ) {
    throw new Error(
      "Native package state is uncertain. Review the inventory and run devkit verify.",
    );
  }
  const output = (
    status: string,
    changes: ReturnType<typeof parseTransactionPreview> = [],
    checks: ReturnType<typeof verify> = [],
  ) => {
    if (options.json) {
      console.log(
        JSON.stringify({ schemaVersion: 1, status, changes, checks }),
      );
    } else {
      console.log("Apply status: " + status);
      for (const check of checks) {
        console.log("  " + check.id + " · " + check.status);
      }
    }
  };
  if (plan.operations.length === 0) {
    output("unchanged");
    return;
  }
  if (!options.dryRun) {
    if (
      !process.stdin.isTTY ||
      !process.stderr.isTTY ||
      process.getuid?.() === 0 ||
      process.geteuid?.() !== process.getuid?.()
    ) {
      throw new Error(
        "Apply needs a normal user and an interactive terminal. Run apply --dry-run to preview.",
      );
    }
    trustedSystemCommand("sudo");
  }
  const steps = transaction(plan);
  const preview = () => {
    const result = controlledCommand(steps.manager, steps.preview);
    if (result.error) {
      throw new Error(
        "Could not read the native transaction preview. Check the local manager and cache.",
      );
    }
    return parseTransactionPreview(
      steps.manager,
      result.status,
      (result.stdout ?? "") + "\n" + (result.stderr ?? ""),
      steps.names,
    );
  };
  const changes = preview();
  if (!options.json) {
    console.error("Reviewed transaction proposes these new packages:");
    for (const change of changes) {
      console.error(
        "  " +
          change.package +
          " " +
          change.version +
          " (" +
          change.source +
          ")",
      );
    }
  }
  if (options.dryRun) {
    output("preview", changes);
    return;
  }
  if (
    !(await approve("Install these packages?")) ||
    !(await approve("Authorize administrator access for this transaction?"))
  ) {
    output("declined");
    return;
  }

  const refresh = () => {
    const platform = options.detect();
    return resolve({
      ...selection,
      platform,
      inventory: inspect(platform, true),
    });
  };
  withInstallJournal(join(homedir(), stateDirectoryName), (append) => {
    const next = refresh();
    if (JSON.stringify(next) !== JSON.stringify(plan)) {
      throw new Error("Target facts changed. Generate and approve a new plan.");
    }
    if (JSON.stringify(preview()) !== JSON.stringify(changes)) {
      throw new Error(
        "The package manager transaction changed. Generate and approve a new plan.",
      );
    }
    append({
      state: "started",
      at: new Date().toISOString(),
      operations: plan.operations,
    });
    let complete = false;
    let checks: ReturnType<typeof verify> = [];
    try {
      const run = controlledCommand(
        "sudo",
        ["--", trustedSystemCommand(steps.manager), ...steps.apply],
        true,
      );
      checks = verify(refresh());
      complete =
        run.status === 0 &&
        plan.operations.every(({ id }) =>
          checks.some(
            (check) => check.id === id && check.status === "verified",
          ),
        );
    } finally {
      append({
        state: complete ? "completed" : "interrupted",
        at: new Date().toISOString(),
        checks,
      });
    }
    if (!complete) {
      throw new Error(
        "Installation is incomplete. Inspect ~/.devkit/install-report.jsonl and the package manager, then replan.",
      );
    }
    output("completed", changes, checks);
  });
}
