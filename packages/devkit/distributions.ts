export const releases = {
  fedora: ["44", "45"],
  ubuntu: ["24.04", "26.04"],
  debian: ["13"],
  arch: ["rolling"],
} as const;

type VersionMode = "fixed" | "rolling" | "mixed" | "unspecified";

function planningTarget<const Id extends string>(
  id: Id,
  label: string,
  guide: string,
  versionMode: VersionMode = "fixed",
  osReleaseId: string | null = id,
) {
  return { id, label, guide, versionMode, osReleaseId };
}

export const planningTargets = [
  planningTarget(
    "linuxmint",
    "Linux Mint",
    "https://linuxmint-user-guide.readthedocs.io/en/latest/",
  ),
  planningTarget(
    "pop",
    "Pop!_OS",
    "https://support.system76.com/articles/package-manager-pop/",
  ),
  planningTarget(
    "zorin",
    "Zorin OS",
    "https://help.zorin.com/docs/apps-games/install-apps/",
  ),
  planningTarget(
    "elementary",
    "elementary OS",
    "https://elementary.io/docs/learning-the-basics",
  ),
  planningTarget("neon", "KDE neon", "https://neon.kde.org/faq"),
  planningTarget(
    "kali",
    "Kali Linux",
    "https://www.kali.org/docs/general-use/kali-linux-sources-list-repositories/",
    "rolling",
  ),
  planningTarget(
    "parrot",
    "Parrot OS",
    "https://parrotsec.org/docs/configuration/parrot-software-management/",
  ),
  planningTarget("devuan", "Devuan", "https://www.devuan.org/os/packages"),
  planningTarget("deepin", "Deepin", "https://www.deepin.org/en/"),
  planningTarget(
    "raspbian",
    "Raspberry Pi OS",
    "https://www.raspberrypi.com/documentation/computers/os.html",
  ),
  planningTarget(
    "rhel",
    "RHEL",
    "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/",
  ),
  planningTarget(
    "centos-stream",
    "CentOS Stream",
    "https://www.centos.org/centos-stream/",
    "fixed",
    "centos",
  ),
  planningTarget("rocky", "Rocky Linux", "https://docs.rockylinux.org/"),
  planningTarget("almalinux", "AlmaLinux", "https://wiki.almalinux.org/"),
  planningTarget(
    "ol",
    "Oracle Linux",
    "https://docs.oracle.com/en/operating-systems/oracle-linux/",
  ),
  planningTarget("amzn", "Amazon Linux", "https://docs.aws.amazon.com/linux/"),
  planningTarget(
    "mageia",
    "Mageia",
    "https://wiki.mageia.org/en/Software_management",
  ),
  planningTarget(
    "openmandriva",
    "OpenMandriva Lx",
    "https://wiki.openmandriva.org/",
    "mixed",
  ),
  planningTarget(
    "manjaro",
    "Manjaro",
    "https://wiki.manjaro.org/index.php/Pacman_Overview",
    "rolling",
  ),
  planningTarget(
    "endeavouros",
    "EndeavourOS",
    "https://discovery.endeavouros.com/",
    "rolling",
  ),
  planningTarget(
    "garuda",
    "Garuda Linux",
    "https://wiki.garudalinux.org/",
    "rolling",
  ),
  planningTarget("cachyos", "CachyOS", "https://wiki.cachyos.org/", "rolling"),
  planningTarget(
    "artix",
    "Artix Linux",
    "https://wiki.artixlinux.org/",
    "rolling",
  ),
  planningTarget("opensuse-leap", "openSUSE Leap", "https://doc.opensuse.org/"),
  planningTarget(
    "opensuse-tumbleweed",
    "openSUSE Tumbleweed",
    "https://doc.opensuse.org/",
    "rolling",
  ),
  planningTarget(
    "sles",
    "SUSE Linux Enterprise Server",
    "https://documentation.suse.com/sles/",
  ),
  planningTarget(
    "nixos",
    "NixOS",
    "https://nixos.org/manual/nixos/stable/",
    "mixed",
  ),
  planningTarget(
    "gentoo",
    "Gentoo",
    "https://wiki.gentoo.org/wiki/Handbook:AMD64/Working/Portage",
    "rolling",
  ),
  planningTarget(
    "alpine",
    "Alpine Linux",
    "https://wiki.alpinelinux.org/wiki/Alpine_Package_Keeper",
    "mixed",
  ),
  planningTarget(
    "void",
    "Void Linux",
    "https://docs.voidlinux.org/xbps/index.html",
    "rolling",
  ),
  planningTarget(
    "slackware",
    "Slackware",
    "https://docs.slackware.com/slackware:package_management",
    "mixed",
  ),
  planningTarget("solus", "Solus", "https://help.getsol.us/", "rolling"),
  planningTarget(
    "guix",
    "GNU Guix System",
    "https://guix.gnu.org/manual/en/",
    "rolling",
  ),
  planningTarget("other", "Other Linux", "", "unspecified", null),
] as const;

export const installableDistros = ["fedora", "ubuntu", "debian"] as const;
export const mappedDistros = [...installableDistros, "arch"] as const;
export const distros = [
  ...mappedDistros,
  ...planningTargets.map(({ id }) => id),
] as const;
export type Distro = (typeof distros)[number];

export const distributions = [
  {
    id: "fedora",
    label: "Fedora",
    releases: releases.fedora,
    automatic: true,
    guide: "https://docs.fedoraproject.org/",
  },
  {
    id: "ubuntu",
    label: "Ubuntu",
    releases: releases.ubuntu,
    automatic: true,
    guide: "https://documentation.ubuntu.com/",
  },
  {
    id: "debian",
    label: "Debian",
    releases: releases.debian,
    automatic: true,
    guide: "https://www.debian.org/doc/",
  },
  {
    id: "arch",
    label: "Arch Linux",
    releases: releases.arch,
    automatic: false,
    guide: "https://wiki.archlinux.org/title/Pacman",
  },
  ...planningTargets.map((target) => ({ ...target, automatic: false })),
] as const;

export function distributionFor(id: string) {
  return distributions.find((target) => target.id === id);
}

export const numericVersion = /^\d{1,4}(?:\.\d{1,3}){0,2}$/;

export function planningVersionAllowed(mode: VersionMode, version: string) {
  if (mode === "rolling" || mode === "unspecified") {
    return version === (mode === "rolling" ? "rolling" : "unknown");
  }
  return (
    version === "unknown" ||
    numericVersion.test(version) ||
    (mode === "mixed" && version === "rolling")
  );
}

export function detectDistribution(
  id: string | undefined,
  version: string | undefined,
  name: string | undefined,
) {
  const mapped = mappedDistros.find((distro) => distro === id);
  if (mapped) {
    return {
      distro: mapped,
      version: mapped === "arch" ? "rolling" : (version ?? "unknown"),
    };
  }
  const target =
    id &&
    planningTargets.find(
      (entry) =>
        entry.osReleaseId === id &&
        (entry.id !== "centos-stream" || name === "CentOS Stream"),
    );
  if (!target) {
    return { distro: "other", version: "unknown" } as const;
  }
  const release =
    target.versionMode === "rolling" ? "rolling" : (version ?? "unknown");
  return {
    distro: target.id,
    version: planningVersionAllowed(target.versionMode, release)
      ? release
      : "unknown",
  };
}
