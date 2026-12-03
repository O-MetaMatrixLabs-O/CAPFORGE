/**
 * Minimal seccomp-BPF denylist, generated in-process (no libseccomp dependency) and handed to bubblewrap via
 * `--seccomp FD`.
 *
 * It returns EPERM for syscalls that a CLI target has no business making and that widen the kernel attack surface or
 * allow escaping/inspecting other processes: ptrace, cross-process memory access, kernel keyring, bpf,
 * perf_event_open, userfaultfd, io_uring, mount/namespace manipulation, module loading, kexec, reboot, swap,
 * clock/host/domain changes, handle-based opens, chroot, personality. On x86_64 the x32 ABI is refused outright and
 * any non-native architecture is killed.
 *
 * This is a denylist, not a minimal allowlist: it reduces, but does not remove, kernel attack surface. Syscall
 * numbers are pinned per architecture; the test suite checks them against the kernel headers when available. Only
 * x86_64 and aarch64 are supported; on other architectures the filter is not generated and the sandbox reports
 * `seccomp: false`.
 */

export const DENIED_SYSCALLS = [
  "ptrace",
  "process_vm_readv",
  "process_vm_writev",
  "keyctl",
  "add_key",
  "request_key",
  "bpf",
  "perf_event_open",
  "userfaultfd",
  "mount",
  "umount2",
  "pivot_root",
  "unshare",
  "setns",
  "kexec_load",
  "kexec_file_load",
  "init_module",
  "finit_module",
  "delete_module",
  "reboot",
  "swapon",
  "swapoff",
  "acct",
  "iopl",
  "ioperm",
  "personality",
  "io_uring_setup",
  "io_uring_enter",
  "io_uring_register",
  "open_by_handle_at",
  "name_to_handle_at",
  "fanotify_init",
  "lookup_dcookie",
  "syslog",
  "quotactl",
  "settimeofday",
  "clock_settime",
  "adjtimex",
  "clock_adjtime",
  "uselib",
  "vhangup",
  "chroot",
  "fsopen",
  "fsconfig",
  "fsmount",
  "fspick",
  "move_mount",
  "open_tree",
  "mount_setattr",
  "setdomainname",
  "sethostname",
] as const;

type Table = Partial<Record<(typeof DENIED_SYSCALLS)[number], number>>;

/** From arch/x86/entry/syscalls/syscall_64.tbl (checked against asm/unistd_64.h in tests). */
export const X86_64: Table = {
  ptrace: 101,
  process_vm_readv: 310,
  process_vm_writev: 311,
  keyctl: 250,
  add_key: 248,
  request_key: 249,
  bpf: 321,
  perf_event_open: 298,
  userfaultfd: 323,
  mount: 165,
  umount2: 166,
  pivot_root: 155,
  unshare: 272,
  setns: 308,
  kexec_load: 246,
  kexec_file_load: 320,
  init_module: 175,
  finit_module: 313,
  delete_module: 176,
  reboot: 169,
  swapon: 167,
  swapoff: 168,
  acct: 163,
  iopl: 172,
  ioperm: 173,
  personality: 135,
  io_uring_setup: 425,
  io_uring_enter: 426,
  io_uring_register: 427,
  open_by_handle_at: 304,
  name_to_handle_at: 303,
  fanotify_init: 300,
  lookup_dcookie: 212,
  syslog: 103,
  quotactl: 179,
  settimeofday: 164,
  clock_settime: 227,
  adjtimex: 159,
  clock_adjtime: 305,
  uselib: 134,
  vhangup: 153,
  chroot: 161,
  fsopen: 430,
  fsconfig: 431,
  fsmount: 432,
  fspick: 433,
  move_mount: 429,
  open_tree: 428,
  mount_setattr: 442,
  setdomainname: 171,
  sethostname: 170,
};

/** From include/uapi/asm-generic/unistd.h (aarch64, riscv64 …; no iopl/ioperm/uselib). */
export const GENERIC: Table = {
  ptrace: 117,
  process_vm_readv: 270,
  process_vm_writev: 271,
  keyctl: 219,
  add_key: 217,
  request_key: 218,
  bpf: 280,
  perf_event_open: 241,
  userfaultfd: 282,
  mount: 40,
  umount2: 39,
  pivot_root: 41,
  unshare: 97,
  setns: 268,
  kexec_load: 104,
  kexec_file_load: 294,
  init_module: 105,
  finit_module: 273,
  delete_module: 106,
  reboot: 142,
  swapon: 224,
  swapoff: 225,
  acct: 89,
  personality: 92,
  io_uring_setup: 425,
  io_uring_enter: 426,
  io_uring_register: 427,
  open_by_handle_at: 265,
  name_to_handle_at: 264,
  fanotify_init: 262,
  lookup_dcookie: 18,
  syslog: 116,
  quotactl: 60,
  settimeofday: 170,
  clock_settime: 112,
  adjtimex: 171,
  clock_adjtime: 266,
  vhangup: 58,
  chroot: 51,
  fsopen: 430,
  fsconfig: 431,
  fsmount: 432,
  fspick: 433,
  move_mount: 429,
  open_tree: 428,
  mount_setattr: 442,
  setdomainname: 162,
  sethostname: 161,
};

const AUDIT_ARCH: Record<string, number> = { x64: 0xc000003e, arm64: 0xc00000b7 };

const BPF_LD_W_ABS = 0x20;
const BPF_JMP_JEQ_K = 0x15;
const BPF_JMP_JGE_K = 0x35;
const BPF_RET_K = 0x06;
const RET_ALLOW = 0x7fff0000;
const RET_KILL_PROCESS = 0x80000000;
const RET_ERRNO_EPERM = 0x00050000 | 1;
const X32_SYSCALL_BIT = 0x40000000;

/** Compiled filter for `process.arch`, or null when the architecture is not supported. */
export function buildSeccompFilter(arch: string = process.arch): Buffer | null {
  const auditArch = AUDIT_ARCH[arch];
  if (auditArch === undefined) return null;
  const table = arch === "x64" ? X86_64 : GENERIC;
  const nrs = [...new Set(Object.values(table))] as number[];
  const prog: [number, number, number, number][] = [];
  prog.push([BPF_LD_W_ABS, 0, 0, 4]); // seccomp_data.arch
  prog.push([BPF_JMP_JEQ_K, 1, 0, auditArch]);
  prog.push([BPF_RET_K, 0, 0, RET_KILL_PROCESS]);
  prog.push([BPF_LD_W_ABS, 0, 0, 0]); // seccomp_data.nr
  if (arch === "x64") {
    prog.push([BPF_JMP_JGE_K, 0, 1, X32_SYSCALL_BIT]);
    prog.push([BPF_RET_K, 0, 0, RET_ERRNO_EPERM]);
  }
  // One compare per denied syscall: match -> jump to the shared EPERM return at the end.
  nrs.forEach((nr, i) => {
    const toDeny = nrs.length - i; // remaining compares after this one, then ALLOW, then DENY
    prog.push([BPF_JMP_JEQ_K, toDeny, 0, nr]);
  });
  prog.push([BPF_RET_K, 0, 0, RET_ALLOW]);
  prog.push([BPF_RET_K, 0, 0, RET_ERRNO_EPERM]);
  const buf = Buffer.alloc(prog.length * 8);
  prog.forEach(([code, jt, jf, k], i) => {
    buf.writeUInt16LE(code, i * 8);
    buf.writeUInt8(jt, i * 8 + 2);
    buf.writeUInt8(jf, i * 8 + 3);
    buf.writeUInt32LE(k >>> 0, i * 8 + 4);
  });
  return buf;
}
