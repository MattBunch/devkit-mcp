// Generated from data/catalogue.json. Run scripts/devkit/generate-native-catalogue.mjs.
import type { ConfigurationModule, Package, Profile } from "../catalogue.ts";

export const manifestVersion = "0.2.0";
export const architectures = [
  "x86_64",
  "arm64"
] as const;
export const profileIds = [
  "minimal",
  "full",
  "wsl",
  "agentic",
  "server",
  "custom"
] as const;
export const profiles: Record<(typeof profileIds)[number], Profile> = {
  "minimal": {
    "name": "Minimal",
    "description": "Essential command-line tools",
    "packages": [
      "git",
      "ripgrep",
      "fd",
      "curl",
      "jq",
      "rsync"
    ]
  },
  "full": {
    "name": "Full workstation",
    "description": "Shell, runtimes, compilers, and editor",
    "packages": [
      "git",
      "ripgrep",
      "fd",
      "curl",
      "jq",
      "rsync",
      "zsh",
      "tmux",
      "zsh-autosuggestions",
      "zsh-syntax-highlighting",
      "node",
      "pnpm",
      "python3",
      "uv",
      "bat",
      "eza",
      "btop",
      "tree",
      "gh",
      "gcc",
      "make",
      "cmake",
      "neovim"
    ]
  },
  "wsl": {
    "name": "WSL2",
    "description": "Linux development inside Windows",
    "packages": [
      "git",
      "ripgrep",
      "fd",
      "curl",
      "jq",
      "rsync",
      "zsh",
      "tmux",
      "zsh-autosuggestions",
      "zsh-syntax-highlighting",
      "node",
      "pnpm",
      "python3",
      "uv"
    ]
  },
  "agentic": {
    "name": "Agentic AI",
    "description": "JavaScript, Python and optional agent clients",
    "packages": [
      "git",
      "ripgrep",
      "fd",
      "curl",
      "jq",
      "rsync",
      "node",
      "pnpm",
      "python3",
      "uv",
      "gh"
    ]
  },
  "server": {
    "name": "Server",
    "description": "Headless development and administration",
    "packages": [
      "git",
      "ripgrep",
      "fd",
      "curl",
      "jq",
      "rsync",
      "tmux",
      "nano"
    ]
  },
  "custom": {
    "name": "Custom",
    "description": "Choose individual tools",
    "packages": []
  }
};
export const catalogue: readonly Package[] = [
  {
    "id": "git",
    "name": "git",
    "description": "Distributed version control",
    "category": "version-control",
    "executable": "git",
    "packages": {
      "fedora": "git",
      "ubuntu": "git",
      "debian": "git",
      "arch": "git"
    },
    "dependencies": [],
    "configuration": "git",
    "optionalDependencies": [
      "git-delta"
    ]
  },
  {
    "id": "ripgrep",
    "name": "ripgrep",
    "description": "Search source text recursively",
    "category": "utilities",
    "executable": "rg",
    "packages": {
      "fedora": "ripgrep",
      "ubuntu": "ripgrep",
      "debian": "ripgrep",
      "arch": "ripgrep"
    },
    "dependencies": []
  },
  {
    "id": "fd",
    "name": "fd",
    "description": "Find files and directories",
    "category": "utilities",
    "executable": "fd",
    "packages": {
      "fedora": "fd-find",
      "ubuntu": "fd-find",
      "debian": "fd-find",
      "arch": "fd"
    },
    "dependencies": [],
    "binaries": {
      "ubuntu": "fdfind",
      "debian": "fdfind"
    }
  },
  {
    "id": "curl",
    "name": "curl",
    "description": "Transfer data over HTTPS",
    "category": "utilities",
    "executable": "curl",
    "packages": {
      "fedora": "curl",
      "ubuntu": "curl",
      "debian": "curl",
      "arch": "curl"
    },
    "dependencies": []
  },
  {
    "id": "jq",
    "name": "jq",
    "description": "Query and transform JSON",
    "category": "utilities",
    "executable": "jq",
    "packages": {
      "fedora": "jq",
      "ubuntu": "jq",
      "debian": "jq",
      "arch": "jq"
    },
    "dependencies": []
  },
  {
    "id": "rsync",
    "name": "rsync",
    "description": "Synchronize files",
    "category": "utilities",
    "executable": "rsync",
    "packages": {
      "fedora": "rsync",
      "ubuntu": "rsync",
      "debian": "rsync",
      "arch": "rsync"
    },
    "dependencies": []
  },
  {
    "id": "zsh",
    "name": "zsh",
    "description": "Interactive Z shell",
    "category": "shell",
    "executable": "zsh",
    "packages": {
      "fedora": "zsh",
      "ubuntu": "zsh",
      "debian": "zsh",
      "arch": "zsh"
    },
    "dependencies": [],
    "configuration": "zsh",
    "optionalDependencies": [
      "zsh-autosuggestions",
      "zsh-syntax-highlighting"
    ]
  },
  {
    "id": "tmux",
    "name": "tmux",
    "description": "Terminal multiplexer",
    "category": "shell",
    "executable": "tmux",
    "packages": {
      "fedora": "tmux",
      "ubuntu": "tmux",
      "debian": "tmux",
      "arch": "tmux"
    },
    "dependencies": [],
    "configuration": "tmux"
  },
  {
    "id": "zsh-autosuggestions",
    "name": "zsh-autosuggestions",
    "description": "Suggest commands from interactive history",
    "category": "shell",
    "executable": "",
    "packages": {
      "fedora": "zsh-autosuggestions",
      "ubuntu": "zsh-autosuggestions",
      "debian": "zsh-autosuggestions",
      "arch": "zsh-autosuggestions"
    },
    "dependencies": [
      "zsh"
    ]
  },
  {
    "id": "zsh-syntax-highlighting",
    "name": "zsh-syntax-highlighting",
    "description": "Highlight interactive command syntax",
    "category": "shell",
    "executable": "",
    "packages": {
      "fedora": "zsh-syntax-highlighting",
      "ubuntu": "zsh-syntax-highlighting",
      "debian": "zsh-syntax-highlighting",
      "arch": "zsh-syntax-highlighting"
    },
    "dependencies": [
      "zsh"
    ]
  },
  {
    "id": "fzf",
    "name": "fzf",
    "description": "Interactive fuzzy finder",
    "category": "shell",
    "executable": "fzf",
    "packages": {
      "fedora": "fzf",
      "ubuntu": "fzf",
      "debian": "fzf",
      "arch": "fzf"
    },
    "dependencies": []
  },
  {
    "id": "zoxide",
    "name": "zoxide",
    "description": "Jump to frequently visited directories",
    "category": "shell",
    "executable": "zoxide",
    "packages": {
      "fedora": "zoxide",
      "debian": "zoxide",
      "arch": "zoxide"
    },
    "dependencies": []
  },
  {
    "id": "starship",
    "name": "starship",
    "description": "Cross-shell prompt",
    "category": "shell",
    "executable": "starship",
    "packages": {},
    "dependencies": [],
    "source": "https://starship.rs/guide/"
  },
  {
    "id": "ghostty",
    "name": "ghostty",
    "description": "Graphical terminal emulator",
    "category": "shell",
    "executable": "ghostty",
    "packages": {},
    "dependencies": [],
    "source": "https://ghostty.org/docs/install/binary",
    "desktop": true,
    "nativeOnly": true,
    "configuration": "ghostty"
  },
  {
    "id": "bat",
    "name": "bat",
    "description": "Read files with syntax highlighting",
    "category": "utilities",
    "executable": "bat",
    "packages": {
      "fedora": "bat",
      "ubuntu": "bat",
      "debian": "bat",
      "arch": "bat"
    },
    "dependencies": [],
    "binaries": {
      "ubuntu": "batcat",
      "debian": "batcat"
    }
  },
  {
    "id": "eza",
    "name": "eza",
    "description": "List files with rich metadata",
    "category": "utilities",
    "executable": "eza",
    "packages": {
      "fedora": "eza",
      "debian": "eza",
      "arch": "eza"
    },
    "dependencies": []
  },
  {
    "id": "btop",
    "name": "btop",
    "description": "Monitor system resources",
    "category": "utilities",
    "executable": "btop",
    "packages": {
      "fedora": "btop",
      "ubuntu": "btop",
      "debian": "btop",
      "arch": "btop"
    },
    "dependencies": []
  },
  {
    "id": "tree",
    "name": "tree",
    "description": "List directory trees",
    "category": "utilities",
    "executable": "tree",
    "packages": {
      "fedora": "tree",
      "ubuntu": "tree",
      "debian": "tree",
      "arch": "tree"
    },
    "dependencies": []
  },
  {
    "id": "fastfetch",
    "name": "fastfetch",
    "description": "Show system information locally",
    "category": "utilities",
    "executable": "fastfetch",
    "packages": {
      "fedora": "fastfetch",
      "arch": "fastfetch"
    },
    "dependencies": []
  },
  {
    "id": "dust",
    "name": "dust",
    "description": "Summarize disk usage",
    "category": "utilities",
    "executable": "dust",
    "packages": {},
    "dependencies": [],
    "source": "https://github.com/bootandy/dust/releases"
  },
  {
    "id": "yq",
    "name": "yq",
    "description": "Mike Farah's YAML processor",
    "category": "utilities",
    "executable": "yq",
    "packages": {},
    "dependencies": [],
    "source": "https://github.com/mikefarah/yq/releases"
  },
  {
    "id": "wget",
    "name": "wget",
    "description": "Download files",
    "category": "utilities",
    "executable": "wget",
    "packages": {
      "fedora": "wget",
      "ubuntu": "wget",
      "debian": "wget",
      "arch": "wget"
    },
    "dependencies": []
  },
  {
    "id": "git-delta",
    "name": "git-delta",
    "description": "Display Git diffs with syntax highlighting",
    "category": "version-control",
    "executable": "delta",
    "packages": {
      "fedora": "git-delta",
      "debian": "git-delta",
      "arch": "git-delta"
    },
    "dependencies": [
      "git"
    ]
  },
  {
    "id": "gh",
    "name": "gh",
    "description": "GitHub CLI",
    "category": "version-control",
    "executable": "gh",
    "packages": {
      "fedora": "gh",
      "ubuntu": "gh",
      "debian": "gh",
      "arch": "github-cli"
    },
    "dependencies": []
  },
  {
    "id": "git-lfs",
    "name": "git-lfs",
    "description": "Git large-file client",
    "category": "version-control",
    "executable": "git-lfs",
    "packages": {
      "fedora": "git-lfs",
      "ubuntu": "git-lfs",
      "debian": "git-lfs",
      "arch": "git-lfs"
    },
    "dependencies": [
      "git"
    ]
  },
  {
    "id": "lazygit",
    "name": "lazygit",
    "description": "Terminal interface for Git",
    "category": "version-control",
    "executable": "lazygit",
    "packages": {
      "fedora": "lazygit",
      "arch": "lazygit"
    },
    "dependencies": [
      "git"
    ]
  },
  {
    "id": "node",
    "name": "node",
    "description": "Node.js 24 runtime",
    "category": "runtime",
    "executable": "node",
    "packages": {},
    "dependencies": [],
    "source": "https://nodejs.org/en/download",
    "major": 24
  },
  {
    "id": "pnpm",
    "name": "pnpm",
    "description": "pnpm 11 JavaScript package manager",
    "category": "runtime",
    "executable": "pnpm",
    "packages": {},
    "dependencies": [
      "node"
    ],
    "source": "https://pnpm.io/installation",
    "major": 11
  },
  {
    "id": "python3",
    "name": "python3",
    "description": "Python 3 runtime",
    "category": "runtime",
    "executable": "python3",
    "packages": {
      "fedora": "python3",
      "ubuntu": "python3",
      "debian": "python3",
      "arch": "python"
    },
    "dependencies": []
  },
  {
    "id": "uv",
    "name": "uv",
    "description": "Python project and package manager",
    "category": "runtime",
    "executable": "uv",
    "packages": {
      "fedora": "uv",
      "arch": "uv"
    },
    "dependencies": [],
    "source": "https://docs.astral.sh/uv/getting-started/installation/"
  },
  {
    "id": "java",
    "name": "java",
    "description": "Java 21 development kit",
    "category": "runtime",
    "executable": "javac",
    "packages": {},
    "dependencies": [],
    "source": "https://adoptium.net/",
    "major": 21
  },
  {
    "id": "dotnet",
    "name": "dotnet",
    "description": ".NET 10 SDK",
    "category": "runtime",
    "executable": "dotnet",
    "packages": {},
    "dependencies": [],
    "source": "https://learn.microsoft.com/en-us/dotnet/core/install/linux",
    "major": 10
  },
  {
    "id": "gcc",
    "name": "gcc",
    "description": "GNU C compiler",
    "category": "runtime",
    "executable": "gcc",
    "packages": {
      "fedora": "gcc",
      "ubuntu": "gcc",
      "debian": "gcc",
      "arch": "gcc"
    },
    "dependencies": []
  },
  {
    "id": "make",
    "name": "make",
    "description": "GNU build automation",
    "category": "runtime",
    "executable": "make",
    "packages": {
      "fedora": "make",
      "ubuntu": "make",
      "debian": "make",
      "arch": "make"
    },
    "dependencies": []
  },
  {
    "id": "cmake",
    "name": "cmake",
    "description": "Cross-platform build configuration",
    "category": "runtime",
    "executable": "cmake",
    "packages": {
      "fedora": "cmake",
      "ubuntu": "cmake",
      "debian": "cmake",
      "arch": "cmake"
    },
    "dependencies": []
  },
  {
    "id": "codex",
    "name": "codex",
    "description": "OpenAI Codex CLI",
    "category": "agent",
    "executable": "codex",
    "packages": {},
    "dependencies": [],
    "source": "https://github.com/openai/codex/releases"
  },
  {
    "id": "claude",
    "name": "claude",
    "description": "Claude Code",
    "category": "agent",
    "executable": "claude",
    "packages": {},
    "dependencies": [],
    "source": "https://code.claude.com/docs/en/setup"
  },
  {
    "id": "mcp-inspector",
    "name": "mcp-inspector",
    "description": "MCP protocol inspection tool",
    "category": "agent",
    "executable": "",
    "packages": {},
    "dependencies": [
      "node"
    ],
    "source": "https://github.com/modelcontextprotocol/inspector"
  },
  {
    "id": "docker",
    "name": "docker",
    "description": "Docker container tooling",
    "category": "infrastructure",
    "executable": "docker",
    "packages": {},
    "dependencies": [],
    "source": "https://docs.docker.com/engine/install/",
    "conflicts": [
      "podman"
    ],
    "nativeOnly": true
  },
  {
    "id": "podman",
    "name": "podman",
    "description": "Rootless-capable container tooling",
    "category": "infrastructure",
    "executable": "podman",
    "packages": {
      "fedora": "podman",
      "ubuntu": "podman",
      "debian": "podman",
      "arch": "podman"
    },
    "dependencies": [],
    "conflicts": [
      "docker"
    ],
    "nativeOnly": true
  },
  {
    "id": "postgresql-client",
    "name": "postgresql-client",
    "description": "PostgreSQL command-line client",
    "category": "infrastructure",
    "executable": "psql",
    "packages": {
      "fedora": "postgresql",
      "ubuntu": "postgresql-client",
      "debian": "postgresql-client",
      "arch": "postgresql-libs"
    },
    "dependencies": []
  },
  {
    "id": "sqlite",
    "name": "sqlite",
    "description": "SQLite command-line client",
    "category": "infrastructure",
    "executable": "sqlite3",
    "packages": {
      "fedora": "sqlite",
      "ubuntu": "sqlite3",
      "debian": "sqlite3",
      "arch": "sqlite"
    },
    "dependencies": []
  },
  {
    "id": "neovim",
    "name": "neovim",
    "description": "Terminal text editor",
    "category": "editor",
    "executable": "nvim",
    "packages": {
      "fedora": "neovim",
      "ubuntu": "neovim",
      "debian": "neovim",
      "arch": "neovim"
    },
    "dependencies": []
  },
  {
    "id": "vscode",
    "name": "vscode",
    "description": "Visual Studio Code desktop editor",
    "category": "editor",
    "executable": "code",
    "packages": {},
    "dependencies": [],
    "source": "https://code.visualstudio.com/docs/setup/linux",
    "desktop": true,
    "nativeOnly": true
  },
  {
    "id": "nano",
    "name": "nano",
    "description": "Simple terminal editor",
    "category": "editor",
    "executable": "nano",
    "packages": {
      "fedora": "nano",
      "ubuntu": "nano",
      "debian": "nano",
      "arch": "nano"
    },
    "dependencies": []
  }
];
export const modules: ConfigurationModule[] = [
  {
    "id": "zsh",
    "repository": "https://github.com/MattBunch/zsh-setup",
    "revision": "ac0d0f798da36999fc18eccda63a525b81847d67",
    "prerequisites": [
      "zsh",
      "fd",
      "ripgrep"
    ],
    "footprint": "Zsh startup file and optional login-shell change",
    "limitation": "Upstream installer combines package, shell and configuration changes.",
    "status": "manual",
    "review": "Confirm upstream reuse and review the pinned source before applying."
  },
  {
    "id": "git",
    "repository": "https://github.com/MattBunch/git-setup",
    "revision": "9443d0df75acae72d07cfc235cb4f68694b4ae53",
    "prerequisites": [
      "git"
    ],
    "footprint": "Global Git include blocks and pager",
    "limitation": "Review local Git settings and use the package-free installer if chosen.",
    "status": "manual",
    "review": "Confirm upstream reuse and review the pinned source before applying."
  },
  {
    "id": "tmux",
    "repository": "https://github.com/MattBunch/tmux-setup",
    "revision": "5c36f9f38f03388749522529e2152288d70c374b",
    "prerequisites": [
      "tmux"
    ],
    "footprint": "tmux config link and local overrides",
    "limitation": "Requires tmux 3.2 and tmux-256color terminfo.",
    "status": "manual",
    "review": "Confirm upstream reuse and review the pinned source before applying."
  },
  {
    "id": "ghostty",
    "repository": "https://github.com/MattBunch/ghostty-setup",
    "revision": "21cbaba0ebd0708b1ac9627f59ed5cd212830961",
    "prerequisites": [
      "ghostty"
    ],
    "footprint": "Ghostty XDG loader and managed configuration",
    "limitation": "Requires a compatible desktop installation.",
    "status": "manual",
    "review": "Confirm upstream reuse and review the pinned source before applying."
  }
];
export const releases = {
  "fedora": [
    "44",
    "45"
  ],
  "ubuntu": [
    "24.04",
    "26.04"
  ],
  "debian": [
    "13"
  ],
  "arch": [
    "rolling"
  ]
} as const;
export const installableDistros = [
  "fedora",
  "ubuntu",
  "debian"
] as const;
export const mappedDistros = [
  "fedora",
  "ubuntu",
  "debian",
  "arch"
] as const;
export const distributions = [
  {
    "id": "fedora",
    "label": "Fedora",
    "releases": [
      "44",
      "45"
    ],
    "automatic": true,
    "guide": "https://docs.fedoraproject.org/"
  },
  {
    "id": "ubuntu",
    "label": "Ubuntu",
    "releases": [
      "24.04",
      "26.04"
    ],
    "automatic": true,
    "guide": "https://documentation.ubuntu.com/"
  },
  {
    "id": "debian",
    "label": "Debian",
    "releases": [
      "13"
    ],
    "automatic": true,
    "guide": "https://www.debian.org/doc/"
  },
  {
    "id": "arch",
    "label": "Arch Linux",
    "releases": [
      "rolling"
    ],
    "automatic": false,
    "guide": "https://wiki.archlinux.org/title/Pacman"
  },
  {
    "id": "linuxmint",
    "label": "Linux Mint",
    "guide": "https://linuxmint-user-guide.readthedocs.io/en/latest/",
    "versionMode": "fixed",
    "osReleaseId": "linuxmint",
    "automatic": false
  },
  {
    "id": "pop",
    "label": "Pop!_OS",
    "guide": "https://support.system76.com/articles/package-manager-pop/",
    "versionMode": "fixed",
    "osReleaseId": "pop",
    "automatic": false
  },
  {
    "id": "zorin",
    "label": "Zorin OS",
    "guide": "https://help.zorin.com/docs/apps-games/install-apps/",
    "versionMode": "fixed",
    "osReleaseId": "zorin",
    "automatic": false
  },
  {
    "id": "elementary",
    "label": "elementary OS",
    "guide": "https://elementary.io/docs/learning-the-basics",
    "versionMode": "fixed",
    "osReleaseId": "elementary",
    "automatic": false
  },
  {
    "id": "neon",
    "label": "KDE neon",
    "guide": "https://neon.kde.org/faq",
    "versionMode": "fixed",
    "osReleaseId": "neon",
    "automatic": false
  },
  {
    "id": "kali",
    "label": "Kali Linux",
    "guide": "https://www.kali.org/docs/general-use/kali-linux-sources-list-repositories/",
    "versionMode": "rolling",
    "osReleaseId": "kali",
    "automatic": false
  },
  {
    "id": "parrot",
    "label": "Parrot OS",
    "guide": "https://parrotsec.org/docs/configuration/parrot-software-management/",
    "versionMode": "fixed",
    "osReleaseId": "parrot",
    "automatic": false
  },
  {
    "id": "devuan",
    "label": "Devuan",
    "guide": "https://www.devuan.org/os/packages",
    "versionMode": "fixed",
    "osReleaseId": "devuan",
    "automatic": false
  },
  {
    "id": "deepin",
    "label": "Deepin",
    "guide": "https://www.deepin.org/en/",
    "versionMode": "fixed",
    "osReleaseId": "deepin",
    "automatic": false
  },
  {
    "id": "raspbian",
    "label": "Raspberry Pi OS",
    "guide": "https://www.raspberrypi.com/documentation/computers/os.html",
    "versionMode": "fixed",
    "osReleaseId": "raspbian",
    "automatic": false
  },
  {
    "id": "rhel",
    "label": "RHEL",
    "guide": "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/",
    "versionMode": "fixed",
    "osReleaseId": "rhel",
    "automatic": false
  },
  {
    "id": "centos-stream",
    "label": "CentOS Stream",
    "guide": "https://www.centos.org/centos-stream/",
    "versionMode": "fixed",
    "osReleaseId": "centos",
    "automatic": false
  },
  {
    "id": "rocky",
    "label": "Rocky Linux",
    "guide": "https://docs.rockylinux.org/",
    "versionMode": "fixed",
    "osReleaseId": "rocky",
    "automatic": false
  },
  {
    "id": "almalinux",
    "label": "AlmaLinux",
    "guide": "https://wiki.almalinux.org/",
    "versionMode": "fixed",
    "osReleaseId": "almalinux",
    "automatic": false
  },
  {
    "id": "ol",
    "label": "Oracle Linux",
    "guide": "https://docs.oracle.com/en/operating-systems/oracle-linux/",
    "versionMode": "fixed",
    "osReleaseId": "ol",
    "automatic": false
  },
  {
    "id": "amzn",
    "label": "Amazon Linux",
    "guide": "https://docs.aws.amazon.com/linux/",
    "versionMode": "fixed",
    "osReleaseId": "amzn",
    "automatic": false
  },
  {
    "id": "mageia",
    "label": "Mageia",
    "guide": "https://wiki.mageia.org/en/Software_management",
    "versionMode": "fixed",
    "osReleaseId": "mageia",
    "automatic": false
  },
  {
    "id": "openmandriva",
    "label": "OpenMandriva Lx",
    "guide": "https://wiki.openmandriva.org/",
    "versionMode": "mixed",
    "osReleaseId": "openmandriva",
    "automatic": false
  },
  {
    "id": "manjaro",
    "label": "Manjaro",
    "guide": "https://wiki.manjaro.org/index.php/Pacman_Overview",
    "versionMode": "rolling",
    "osReleaseId": "manjaro",
    "automatic": false
  },
  {
    "id": "endeavouros",
    "label": "EndeavourOS",
    "guide": "https://discovery.endeavouros.com/",
    "versionMode": "rolling",
    "osReleaseId": "endeavouros",
    "automatic": false
  },
  {
    "id": "garuda",
    "label": "Garuda Linux",
    "guide": "https://wiki.garudalinux.org/",
    "versionMode": "rolling",
    "osReleaseId": "garuda",
    "automatic": false
  },
  {
    "id": "cachyos",
    "label": "CachyOS",
    "guide": "https://wiki.cachyos.org/",
    "versionMode": "rolling",
    "osReleaseId": "cachyos",
    "automatic": false
  },
  {
    "id": "artix",
    "label": "Artix Linux",
    "guide": "https://wiki.artixlinux.org/",
    "versionMode": "rolling",
    "osReleaseId": "artix",
    "automatic": false
  },
  {
    "id": "opensuse-leap",
    "label": "openSUSE Leap",
    "guide": "https://doc.opensuse.org/",
    "versionMode": "fixed",
    "osReleaseId": "opensuse-leap",
    "automatic": false
  },
  {
    "id": "opensuse-tumbleweed",
    "label": "openSUSE Tumbleweed",
    "guide": "https://doc.opensuse.org/",
    "versionMode": "rolling",
    "osReleaseId": "opensuse-tumbleweed",
    "automatic": false
  },
  {
    "id": "sles",
    "label": "SUSE Linux Enterprise Server",
    "guide": "https://documentation.suse.com/sles/",
    "versionMode": "fixed",
    "osReleaseId": "sles",
    "automatic": false
  },
  {
    "id": "nixos",
    "label": "NixOS",
    "guide": "https://nixos.org/manual/nixos/stable/",
    "versionMode": "mixed",
    "osReleaseId": "nixos",
    "automatic": false
  },
  {
    "id": "gentoo",
    "label": "Gentoo",
    "guide": "https://wiki.gentoo.org/wiki/Handbook:AMD64/Working/Portage",
    "versionMode": "rolling",
    "osReleaseId": "gentoo",
    "automatic": false
  },
  {
    "id": "alpine",
    "label": "Alpine Linux",
    "guide": "https://wiki.alpinelinux.org/wiki/Alpine_Package_Keeper",
    "versionMode": "mixed",
    "osReleaseId": "alpine",
    "automatic": false
  },
  {
    "id": "void",
    "label": "Void Linux",
    "guide": "https://docs.voidlinux.org/xbps/index.html",
    "versionMode": "rolling",
    "osReleaseId": "void",
    "automatic": false
  },
  {
    "id": "slackware",
    "label": "Slackware",
    "guide": "https://docs.slackware.com/slackware:package_management",
    "versionMode": "mixed",
    "osReleaseId": "slackware",
    "automatic": false
  },
  {
    "id": "solus",
    "label": "Solus",
    "guide": "https://help.getsol.us/",
    "versionMode": "rolling",
    "osReleaseId": "solus",
    "automatic": false
  },
  {
    "id": "guix",
    "label": "GNU Guix System",
    "guide": "https://guix.gnu.org/manual/en/",
    "versionMode": "rolling",
    "osReleaseId": "guix",
    "automatic": false
  },
  {
    "id": "other",
    "label": "Other Linux",
    "guide": "",
    "versionMode": "unspecified",
    "osReleaseId": null,
    "automatic": false
  }
] as const;
