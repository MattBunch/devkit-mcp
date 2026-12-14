import type { Distro } from "./distributions.ts";

export {
  architectures,
  catalogue,
  manifestVersion,
  modules,
  profileIds,
  profiles,
} from "./data/catalogue.generated.ts";

type Category =
  | "shell"
  | "utilities"
  | "version-control"
  | "runtime"
  | "agent"
  | "infrastructure"
  | "editor";
export interface Package {
  id: string;
  name: string;
  description: string;
  category: Category;
  executable: string;
  binaries?: Partial<Record<Distro, string>>;
  packages: Partial<Record<Distro, string>>;
  source?: string;
  dependencies: string[];
  optionalDependencies?: string[];
  configuration?: string;
  conflicts?: string[];
  desktop?: boolean;
  nativeOnly?: boolean;
  major?: number;
}

export interface Profile {
  name: string;
  description: string;
  packages: string[];
}

export interface ConfigurationModule {
  id: string;
  repository: string;
  revision: string;
  prerequisites: string[];
  footprint: string;
  limitation: string;
  status: "manual";
  review: string;
}
