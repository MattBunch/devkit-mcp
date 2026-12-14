import { z } from "zod";
import schema from "./catalogue.schema.json" with { type: "json" };

const stableId = /^[a-z0-9][a-z0-9-]{0,39}$/;

function unique(values, label) {
  const set = new Set(values);
  if (set.size !== values.length) {
    throw new Error("Duplicate " + label);
  }
  return set;
}

function checkIDs(values, allowed, label) {
  for (const id of unique(values, label)) {
    if (!allowed.has(id)) {
      throw new Error("Unknown " + label + " " + id);
    }
  }
}

export function validateCatalogue(data) {
  z.fromJSONSchema(schema).parse(data);
  const { catalogue, profiles, distributions, modules } = data;
  const ids = unique(catalogue.map(({ id }) => id), "package ID");
  const moduleIds = unique(modules.map(({ id }) => id), "configuration module ID");
  unique(distributions.map(({ id }) => id), "distribution ID");
  unique(data.architectures, "architecture");
  unique(distributions.map((target) => ("osReleaseId" in target ? target.osReleaseId : target.id)).filter(Boolean), "os-release ID");
  const mapped = new Set(distributions.filter((target) => "releases" in target).map(({ id }) => id));
  if (!Object.hasOwn(profiles, "minimal")) {
    throw new Error("The minimal profile is required by the CLI default");
  }
  for (const [id, profile] of Object.entries(profiles)) {
    if (!stableId.test(id)) {
      throw new Error("Invalid profile ID " + id);
    }
    checkIDs(profile.packages, ids, id + " profile package");
  }
  for (const target of distributions) {
    if (target.releases) {
      unique(target.releases, target.id + " release");
    }
  }
  for (const item of catalogue) {
    checkIDs(Object.keys(item.packages), mapped, item.id + " mapping distro");
    checkIDs(Object.keys(item.binaries ?? {}), mapped, item.id + " alias distro");
    for (const [field, related] of [
      ["dependency", item.dependencies],
      ["optional dependency", item.optionalDependencies ?? []],
      ["conflict", item.conflicts ?? []],
    ]) {
      checkIDs(related, ids, item.id + " " + field);
      if (related.includes(item.id)) {
        throw new Error(item.id + " lists itself as a " + field);
      }
    }
    if (item.configuration) {
      checkIDs([item.configuration], moduleIds, item.id + " configuration");
    }
  }
  for (const module of modules) {
    checkIDs(module.prerequisites, ids, module.id + " configuration prerequisite");
  }

  const byId = new Map(catalogue.map((item) => [item.id, item]));
  const visited = new Set();
  const visiting = new Set();
  function visit(id) {
    if (visiting.has(id)) {
      throw new Error("Required dependency cycle at " + id);
    }
    if (visited.has(id)) {
      return;
    }
    visiting.add(id);
    for (const dependency of byId.get(id).dependencies) {
      visit(dependency);
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of ids) {
    visit(id);
  }
}
