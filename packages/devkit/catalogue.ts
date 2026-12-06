import type { Distro } from "./distributions.ts";

export const manifestVersion = "0.2.0";
export const architectures = ["x86_64", "arm64"] as const;
export const profileIds = [
  "minimal",
  "full",
  "wsl",
  "agentic",
  "server",
  "custom",
] as const;
type Category =
  | "shell"
  | "utilities"
  | "version-control"
  | "runtime"
  | "agent"
  | "infrastructure"
  | "editor";
interface Package {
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

function native(
  id: string,
  category: Category,
  description: string,
  packages: Package["packages"],
  overrides: Partial<Package> = {},
): Package {
  return {
    id,
    name: id,
    description,
    category,
    executable: id,
    packages,
    dependencies: [],
    ...overrides,
  };
}
function common(
  id: string,
  category: Category,
  description: string,
  overrides: Partial<Package> = {},
): Package {
  return native(
    id,
    category,
    description,
    { fedora: id, ubuntu: id, debian: id, arch: id },
    overrides,
  );
}
function manual(
  id: string,
  category: Category,
  description: string,
  source: string,
  overrides: Partial<Package> = {},
): Package {
  return native(id, category, description, {}, { source, ...overrides });
}
export const catalogue = [
  common("git", "version-control", "Distributed version control", {
    configuration: "git",
    optionalDependencies: ["git-delta"],
  }),
  common("ripgrep", "utilities", "Search source text recursively", {
    executable: "rg",
  }),
  native(
    "fd",
    "utilities",
    "Find files and directories",
    { fedora: "fd-find", ubuntu: "fd-find", debian: "fd-find", arch: "fd" },
    { binaries: { ubuntu: "fdfind", debian: "fdfind" } },
  ),
  common("curl", "utilities", "Transfer data over HTTPS"),
  common("jq", "utilities", "Query and transform JSON"),
  common("rsync", "utilities", "Synchronize files"),
  common("zsh", "shell", "Interactive Z shell", {
    configuration: "zsh",
    optionalDependencies: ["zsh-autosuggestions", "zsh-syntax-highlighting"],
  }),
  common("tmux", "shell", "Terminal multiplexer", { configuration: "tmux" }),
  common(
    "zsh-autosuggestions",
    "shell",
    "Suggest commands from interactive history",
    { executable: "", dependencies: ["zsh"] },
  ),
  common(
    "zsh-syntax-highlighting",
    "shell",
    "Highlight interactive command syntax",
    { executable: "", dependencies: ["zsh"] },
  ),
  common("fzf", "shell", "Interactive fuzzy finder"),
  native("zoxide", "shell", "Jump to frequently visited directories", {
    fedora: "zoxide",
    debian: "zoxide",
    arch: "zoxide",
  }),
  manual(
    "starship",
    "shell",
    "Cross-shell prompt",
    "https://starship.rs/guide/",
  ),
  manual(
    "ghostty",
    "shell",
    "Graphical terminal emulator",
    "https://ghostty.org/docs/install/binary",
    { desktop: true, nativeOnly: true, configuration: "ghostty" },
  ),
  common("bat", "utilities", "Read files with syntax highlighting", {
    binaries: { ubuntu: "batcat", debian: "batcat" },
  }),
  native("eza", "utilities", "List files with rich metadata", {
    fedora: "eza",
    debian: "eza",
    arch: "eza",
  }),
  common("btop", "utilities", "Monitor system resources"),
  common("tree", "utilities", "List directory trees"),
  native("fastfetch", "utilities", "Show system information locally", {
    fedora: "fastfetch",
    arch: "fastfetch",
  }),
  manual(
    "dust",
    "utilities",
    "Summarize disk usage",
    "https://github.com/bootandy/dust/releases",
  ),
  manual(
    "yq",
    "utilities",
    "Mike Farah's YAML processor",
    "https://github.com/mikefarah/yq/releases",
  ),
  common("wget", "utilities", "Download files"),
  native(
    "git-delta",
    "version-control",
    "Display Git diffs with syntax highlighting",
    { fedora: "git-delta", debian: "git-delta", arch: "git-delta" },
    { executable: "delta", dependencies: ["git"] },
  ),
  native("gh", "version-control", "GitHub CLI", {
    fedora: "gh",
    ubuntu: "gh",
    debian: "gh",
    arch: "github-cli",
  }),
  common("git-lfs", "version-control", "Git large-file client", {
    dependencies: ["git"],
  }),
  native(
    "lazygit",
    "version-control",
    "Terminal interface for Git",
    { fedora: "lazygit", arch: "lazygit" },
    { dependencies: ["git"] },
  ),
  manual(
    "node",
    "runtime",
    "Node.js 24 runtime",
    "https://nodejs.org/en/download",
    { major: 24 },
  ),
  manual(
    "pnpm",
    "runtime",
    "pnpm 11 JavaScript package manager",
    "https://pnpm.io/installation",
    { major: 11, dependencies: ["node"] },
  ),
  native("python3", "runtime", "Python 3 runtime", {
    fedora: "python3",
    ubuntu: "python3",
    debian: "python3",
    arch: "python",
  }),
  native(
    "uv",
    "runtime",
    "Python project and package manager",
    { fedora: "uv", arch: "uv" },
    { source: "https://docs.astral.sh/uv/getting-started/installation/" },
  ),
  manual(
    "java",
    "runtime",
    "Java 21 development kit",
    "https://adoptium.net/",
    { executable: "javac", major: 21 },
  ),
  manual(
    "dotnet",
    "runtime",
    ".NET 10 SDK",
    "https://learn.microsoft.com/en-us/dotnet/core/install/linux",
    { major: 10 },
  ),
  common("gcc", "runtime", "GNU C compiler"),
  common("make", "runtime", "GNU build automation"),
  common("cmake", "runtime", "Cross-platform build configuration"),
  manual(
    "codex",
    "agent",
    "OpenAI Codex CLI",
    "https://github.com/openai/codex/releases",
  ),
  manual(
    "claude",
    "agent",
    "Claude Code",
    "https://code.claude.com/docs/en/setup",
  ),
  manual(
    "mcp-inspector",
    "agent",
    "MCP protocol inspection tool",
    "https://github.com/modelcontextprotocol/inspector",
    { executable: "", dependencies: ["node"] },
  ),
  manual(
    "docker",
    "infrastructure",
    "Docker container tooling",
    "https://docs.docker.com/engine/install/",
    { conflicts: ["podman"], nativeOnly: true },
  ),
  common("podman", "infrastructure", "Rootless-capable container tooling", {
    conflicts: ["docker"],
    nativeOnly: true,
  }),
  native(
    "postgresql-client",
    "infrastructure",
    "PostgreSQL command-line client",
    {
      fedora: "postgresql",
      ubuntu: "postgresql-client",
      debian: "postgresql-client",
      arch: "postgresql-libs",
    },
    { executable: "psql" },
  ),
  native(
    "sqlite",
    "infrastructure",
    "SQLite command-line client",
    { fedora: "sqlite", ubuntu: "sqlite3", debian: "sqlite3", arch: "sqlite" },
    { executable: "sqlite3" },
  ),
  common("neovim", "editor", "Terminal text editor", { executable: "nvim" }),
  manual(
    "vscode",
    "editor",
    "Visual Studio Code desktop editor",
    "https://code.visualstudio.com/docs/setup/linux",
    { executable: "code", desktop: true, nativeOnly: true },
  ),
  common("nano", "editor", "Simple terminal editor"),
] as const;

const minimal = ["git", "ripgrep", "fd", "curl", "jq", "rsync"];
const shell = ["zsh", "tmux", "zsh-autosuggestions", "zsh-syntax-highlighting"];
const runtimes = ["node", "pnpm", "python3", "uv"];
export const profiles = {
  minimal: {
    name: "Minimal",
    description: "Essential command-line tools",
    packages: minimal,
  },
  full: {
    name: "Full workstation",
    description: "Shell, runtimes, compilers, and editor",
    packages: [
      ...minimal,
      ...shell,
      ...runtimes,
      "bat",
      "eza",
      "btop",
      "tree",
      "gh",
      "gcc",
      "make",
      "cmake",
      "neovim",
    ],
  },
  wsl: {
    name: "WSL2",
    description: "Linux development inside Windows",
    packages: [...minimal, ...shell, ...runtimes],
  },
  agentic: {
    name: "Agentic AI",
    description: "JavaScript, Python and optional agent clients",
    packages: [...minimal, ...runtimes, "gh"],
  },
  server: {
    name: "Server",
    description: "Headless development and administration",
    packages: [...minimal, "tmux", "nano"],
  },
  custom: {
    name: "Custom",
    description: "Choose individual tools",
    packages: [],
  },
};

export const modules = [
  {
    id: "zsh",
    repository: "https://github.com/MattBunch/zsh-setup",
    revision: "ac0d0f798da36999fc18eccda63a525b81847d67",
    prerequisites: ["zsh", "fd", "ripgrep"],
    footprint: "Zsh startup file and optional login-shell change",
    limitation:
      "Upstream installer combines package, shell and configuration changes.",
  },
  {
    id: "git",
    repository: "https://github.com/MattBunch/git-setup",
    revision: "9443d0df75acae72d07cfc235cb4f68694b4ae53",
    prerequisites: ["git"],
    footprint: "Global Git include blocks and pager",
    limitation:
      "Review local Git settings and use the package-free installer if chosen.",
  },
  {
    id: "tmux",
    repository: "https://github.com/MattBunch/tmux-setup",
    revision: "5c36f9f38f03388749522529e2152288d70c374b",
    prerequisites: ["tmux"],
    footprint: "tmux config link and local overrides",
    limitation: "Requires tmux 3.2 and tmux-256color terminfo.",
  },
  {
    id: "ghostty",
    repository: "https://github.com/MattBunch/ghostty-setup",
    revision: "21cbaba0ebd0708b1ac9627f59ed5cd212830961",
    prerequisites: ["ghostty"],
    footprint: "Ghostty XDG loader and managed configuration",
    limitation: "Requires a compatible desktop installation.",
  },
].map((module) => ({
  ...module,
  status: "manual" as const,
  review:
    "Confirm upstream reuse and review the pinned source before applying.",
}));
