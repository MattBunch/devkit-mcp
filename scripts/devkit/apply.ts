import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { resolve, type Plan, type Selection } from "@devkit/core";
import { command, inspect, transaction, verify } from "./local.ts";
import { stateDirectoryName } from "./devkit.constants.ts";
import { withInstallJournal } from "./install-journal.ts";

async function approve(message: string) {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stderr,
    terminal: true,
  });
  try {
    return (
      (await terminal.question(`${message} Type yes to approve: `)) === "yes"
    );
  } finally {
    terminal.close();
  }
}

export async function apply(plan: Plan, selection: Selection) {
  if (plan.compatibility !== "eligible") {
    throw new Error("This platform is planning-only or unsupported.");
  }
  if (plan.operations.length === 0) {
    console.log(
      "No missing native packages. Review manual items and run devkit verify.",
    );
    return;
  }
  if (
    !process.stdin.isTTY ||
    !process.stderr.isTTY ||
    process.getuid?.() === 0
  ) {
    throw new Error(
      "Apply needs an interactive terminal and a normal user. Run it directly to approve changes.",
    );
  }
  const steps = transaction(plan);
  const preview = command(steps.manager, steps.preview);
  const output = `${preview.stdout ?? ""}\n${preview.stderr ?? ""}`;
  console.log(output);
  const validDnfPreview =
    steps.manager === "dnf" &&
    preview.status === 1 &&
    /Operation aborted|Exiting on user command/i.test(output) &&
    /Transaction Summary/i.test(output);
  if (
    (preview.status !== 0 && !validDnfPreview) ||
    /^\s*(Remv\s|Removing\b|Replacing\b|Downgrading\b|Obsoleting\b)/im.test(
      output,
    )
  ) {
    throw new Error(
      "The native preview failed or requires removals/replacements. If package metadata is missing, refresh it separately and rerun the plan.",
    );
  }
  if (
    !(await approve("Reconcile these packages?")) ||
    !(await approve("Allow administrator package installation?"))
  ) {
    console.log("Apply declined.");
    return;
  }

  withInstallJournal(join(homedir(), stateDirectoryName), (append) => {
    const next = resolve({ ...selection, inventory: inspect(plan.platform) });
    if (JSON.stringify(next.operations) !== JSON.stringify(plan.operations)) {
      throw new Error(
        "Package inventory changed. Generate and approve a new plan.",
      );
    }
    append({
      state: "started",
      at: new Date().toISOString(),
      operations: plan.operations,
    });
    const run = command(
      "sudo",
      [`/usr/bin/${steps.manager}`, ...steps.apply],
      true,
    );
    const checks = verify(
      resolve({ ...selection, inventory: inspect(plan.platform) }),
    );
    append({
      state: run.status === 0 ? "completed" : "interrupted",
      at: new Date().toISOString(),
      checks,
    });
    console.log(JSON.stringify(checks, null, 2));
    if (
      run.status !== 0 ||
      plan.operations.some(
        ({ id }) =>
          !checks.some(
            (check) => check.id === id && check.status === "verified",
          ),
      )
    ) {
      throw new Error(
        "Installation was incomplete. Review the local report, then replan and rerun.",
      );
    }
  });
}
