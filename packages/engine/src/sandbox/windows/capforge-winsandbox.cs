// capforge-winsandbox: the CAPFORGE Windows sandbox helper (ADR-0015).
//
// Starts ONE target process inside a fresh, per-run AppContainer (Low integrity, no capabilities unless the caller
// passes --network) and a Job Object (process count, optional memory and CPU-time limits, kill-on-close, UI
// restrictions). The process is created suspended, assigned to the job, and only then resumed, so it never runs
// outside the job. stdin/stdout/stderr of this helper are handed to the target unchanged; the helper itself never
// writes to them. Progress and errors go to a status file (one JSON object per line) in a directory the target
// cannot see, which the Node side reads to decide whether the sandbox really started (fail closed).
//
// Written in C# 5 on purpose: the csc.exe that ships with .NET Framework 4.x (part of every Windows 10/11 install)
// compiles it on first use, so there is no binary in the repository and no extra dependency. This file is
// security-relevant; review changes to it like changes to packages/engine/src/sandbox/bwrap.ts.
//
// Usage (the Node side builds these arguments; humans should not need to):
//   run:     --profile NAME --status FILE --cwd DIR --app EXE --cmdline-b64 B64 --timeout-ms N
//            [--memory-bytes N] [--cpu-seconds N] [--max-processes N] [--network]
//            [--grant-ro PATH]... [--grant-rw PATH]...
//   cleanup: --cleanup --profile NAME [--path PATH]...
//   sweep:   --sweep --lease-dir DIR      (remove leftovers of crashed calls recorded by their lease files)
//   info:    --proc-start PID            (print the creation time of a process, as a Windows FILETIME)
//
// Crash leftovers and concurrency: before a call, the Node side writes a lease file <lease-dir>/<profile>.json that
// records the profile, the paths that may be granted and the owning Node process. Run mode is given --lease DIR and
// records its own pid and creation time in that lease before it creates the profile. ACL changes (grants and revokes)
// are read-modify-write operations on a DACL, so they are serialized across processes with a named mutex; each run
// only adds or removes ACEs for its own per-run SID.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text.RegularExpressions;
using System.Threading;
using System.Text;

namespace Capforge.WinSandbox
{
    [StructLayout(LayoutKind.Sequential)]
    internal struct STARTUPINFO
    {
        public int cb;
        public IntPtr lpReserved;
        public IntPtr lpDesktop;
        public IntPtr lpTitle;
        public int dwX;
        public int dwY;
        public int dwXSize;
        public int dwYSize;
        public int dwXCountChars;
        public int dwYCountChars;
        public int dwFillAttribute;
        public int dwFlags;
        public short wShowWindow;
        public short cbReserved2;
        public IntPtr lpReserved2;
        public IntPtr hStdInput;
        public IntPtr hStdOutput;
        public IntPtr hStdError;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct STARTUPINFOEX
    {
        public STARTUPINFO StartupInfo;
        public IntPtr lpAttributeList;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PROCESS_INFORMATION
    {
        public IntPtr hProcess;
        public IntPtr hThread;
        public int dwProcessId;
        public int dwThreadId;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct SECURITY_CAPABILITIES
    {
        public IntPtr AppContainerSid;
        public IntPtr Capabilities;
        public uint CapabilityCount;
        public uint Reserved;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct SID_AND_ATTRIBUTES
    {
        public IntPtr Sid;
        public uint Attributes;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct IO_COUNTERS
    {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    internal static class Native
    {
        [DllImport("userenv.dll", CharSet = CharSet.Unicode)]
        public static extern int CreateAppContainerProfile(string name, string displayName, string description,
            IntPtr capabilities, uint capabilityCount, out IntPtr sid);

        [DllImport("userenv.dll", CharSet = CharSet.Unicode)]
        public static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);

        [DllImport("userenv.dll", CharSet = CharSet.Unicode)]
        public static extern int DeleteAppContainerProfile(string name);

        [DllImport("advapi32.dll", SetLastError = true)]
        public static extern IntPtr FreeSid(IntPtr sid);

        [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool ConvertSidToStringSidW(IntPtr sid, out IntPtr str);

        [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool ConvertStringSidToSidW(string str, out IntPtr sid);

        [DllImport("kernel32.dll")]
        public static extern IntPtr LocalFree(IntPtr p);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr CreateJobObjectW(IntPtr attributes, string name);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool TerminateJobObject(IntPtr job, uint exitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value,
            IntPtr size, IntPtr previousValue, IntPtr returnSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern void DeleteProcThreadAttributeList(IntPtr list);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool CreateProcessW(string applicationName, StringBuilder commandLine,
            IntPtr processAttributes, IntPtr threadAttributes, bool inheritHandles, uint creationFlags,
            IntPtr environment, string currentDirectory, ref STARTUPINFOEX startupInfo,
            out PROCESS_INFORMATION processInformation);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern uint ResumeThread(IntPtr thread);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool GetExitCodeProcess(IntPtr process, out uint exitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool TerminateProcess(IntPtr process, uint exitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr handle);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GetStdHandle(int which);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr OpenProcess(uint access, bool inheritHandle, uint processId);

        [DllImport("kernel32.dll")]
        public static extern IntPtr GetCurrentProcess();

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool GetProcessTimes(IntPtr process, out long creation, out long exit, out long kernel,
            out long user);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint processId);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool Process32FirstW(IntPtr snapshot, ref PROCESSENTRY32W entry);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool Process32NextW(IntPtr snapshot, ref PROCESSENTRY32W entry);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool QueryFullProcessImageNameW(IntPtr process, uint flags, StringBuilder name,
            ref uint size);

        [DllImport("ntdll.dll")]
        public static extern int NtQueryInformationProcess(IntPtr process, int infoClass, IntPtr info, int length,
            out int returnLength);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    internal struct PROCESSENTRY32W
    {
        public uint dwSize;
        public uint cntUsage;
        public uint th32ProcessID;
        public IntPtr th32DefaultHeapID;
        public uint th32ModuleID;
        public uint cntThreads;
        public uint th32ParentProcessID;
        public int pcPriClassBase;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szExeFile;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct UNICODE_STRING
    {
        public ushort Length;
        public ushort MaximumLength;
        public IntPtr Buffer;
    }

    internal sealed class SandboxException : Exception
    {
        public readonly string Stage;
        public readonly int Win32;

        public SandboxException(string stage, string message, int win32) : base(message)
        {
            Stage = stage;
            Win32 = win32;
        }
    }

    internal sealed class Status : IDisposable
    {
        private readonly StreamWriter writer;

        public Status(string path)
        {
            var stream = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.Read);
            writer = new StreamWriter(stream, new UTF8Encoding(false));
        }

        public void Write(params string[] keyValues)
        {
            var sb = new StringBuilder("{");
            for (int i = 0; i + 1 < keyValues.Length; i += 2)
            {
                if (i > 0) sb.Append(',');
                sb.Append(Json(keyValues[i])).Append(':');
                string v = keyValues[i + 1];
                // Values starting with '#' are raw JSON (numbers, booleans); everything else is a string.
                if (v != null && v.Length > 0 && v[0] == '#') sb.Append(v.Substring(1));
                else sb.Append(Json(v));
            }
            sb.Append('}');
            writer.WriteLine(sb.ToString());
            writer.Flush();
        }

        public static string Json(string s)
        {
            if (s == null) return "null";
            var sb = new StringBuilder("\"");
            foreach (char c in s)
            {
                if (c == '"') sb.Append("\\\"");
                else if (c == '\\') sb.Append("\\\\");
                else if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
                else sb.Append(c);
            }
            return sb.Append('"').ToString();
        }

        public void Dispose()
        {
            writer.Dispose();
        }
    }

    internal static class Program
    {
        private const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000;
        private const uint CREATE_SUSPENDED = 0x00000004;
        private const uint CREATE_NO_WINDOW = 0x08000000;
        private const int STARTF_USESTDHANDLES = 0x00000100;
        private const int PROC_THREAD_ATTRIBUTE_HANDLE_LIST = 0x00020002;
        private const int PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES = 0x00020009;
        private const int JobObjectBasicUIRestrictions = 4;
        private const int JobObjectExtendedLimitInformation = 9;
        private const uint JOB_OBJECT_LIMIT_JOB_TIME = 0x00000004;
        private const uint JOB_OBJECT_LIMIT_ACTIVE_PROCESS = 0x00000008;
        private const uint JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x00000100;
        private const uint JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION = 0x00000400;
        private const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;
        // HANDLES | READCLIPBOARD | WRITECLIPBOARD | SYSTEMPARAMETERS | DISPLAYSETTINGS | GLOBALATOMS | DESKTOP | EXITWINDOWS
        private const uint JOB_OBJECT_UILIMIT_ALL = 0x000000FF;
        private const uint HANDLE_FLAG_INHERIT = 0x00000001;
        private const uint SE_GROUP_ENABLED = 0x00000004;
        private const uint WAIT_TIMEOUT = 0x00000102;
        private const int STD_INPUT_HANDLE = -10;
        private const int STD_OUTPUT_HANDLE = -11;
        private const int STD_ERROR_HANDLE = -12;
        private const string INTERNET_CLIENT_CAPABILITY = "S-1-15-3-1";
        private const int EXIT_HELPER_FAILED = 125;

        private sealed class Options
        {
            public bool Cleanup;
            public bool GrantOnly;
            public string Profile;
            public string StatusPath;
            public string Cwd;
            public string App;
            public string CommandLine;
            public uint TimeoutMs;
            public ulong MemoryBytes;
            public ulong CpuSeconds;
            public uint MaxProcesses = 32;
            public bool Network;
            public readonly List<KeyValuePair<string, bool>> Grants = new List<KeyValuePair<string, bool>>();
            public readonly List<string> Paths = new List<string>();
            public string LeaseDir;
            public bool Sweep;
            public uint ProcStartPid;
            public bool ProcStart;
        }

        private static int Main(string[] args)
        {
            Options o;
            try
            {
                o = Parse(args);
            }
            catch (Exception e)
            {
                Console.Error.WriteLine("capforge-winsandbox: " + e.Message);
                return EXIT_HELPER_FAILED;
            }
            if (o.ProcStart) return ProcStartMode(o);
            if (o.Sweep) return Sweep.Run(o.LeaseDir);
            if (o.Cleanup) return CleanupMode(o);
            if (o.GrantOnly) return GrantOnlyMode(o);
            Status status;
            try
            {
                status = new Status(o.StatusPath);
            }
            catch (Exception e)
            {
                Console.Error.WriteLine("capforge-winsandbox: cannot create the status file: " + e.Message);
                return EXIT_HELPER_FAILED;
            }
            using (status)
            {
                return RunMode(o, status);
            }
        }

        private static Options Parse(string[] args)
        {
            var o = new Options();
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                Func<string> next = delegate
                {
                    if (i + 1 >= args.Length) throw new ArgumentException("missing value for " + a);
                    return args[++i];
                };
                switch (a)
                {
                    case "--cleanup": o.Cleanup = true; break;
                    case "--profile": o.Profile = next(); break;
                    case "--status": o.StatusPath = next(); break;
                    case "--cwd": o.Cwd = next(); break;
                    case "--app": o.App = next(); break;
                    case "--cmdline-b64": o.CommandLine = Encoding.UTF8.GetString(Convert.FromBase64String(next())); break;
                    case "--timeout-ms": o.TimeoutMs = uint.Parse(next()); break;
                    case "--memory-bytes": o.MemoryBytes = ulong.Parse(next()); break;
                    case "--cpu-seconds": o.CpuSeconds = ulong.Parse(next()); break;
                    case "--max-processes": o.MaxProcesses = uint.Parse(next()); break;
                    case "--network": o.Network = true; break;
                    case "--grant-ro": o.Grants.Add(new KeyValuePair<string, bool>(next(), false)); break;
                    case "--grant-rw": o.Grants.Add(new KeyValuePair<string, bool>(next(), true)); break;
                    case "--path": o.Paths.Add(next()); break;
                    case "--lease-dir": o.LeaseDir = next(); break;
                    case "--sweep": o.Sweep = true; break;
                    case "--grant-only": o.GrantOnly = true; break;
                    case "--proc-start":
                        o.ProcStart = true;
                        o.ProcStartPid = uint.Parse(next());
                        break;
                    default: throw new ArgumentException("unknown argument " + a);
                }
            }
            if (o.ProcStart) return o;
            if (o.Sweep)
            {
                if (string.IsNullOrEmpty(o.LeaseDir)) throw new ArgumentException("--lease-dir is required for --sweep");
                return o;
            }
            if (string.IsNullOrEmpty(o.Profile)) throw new ArgumentException("--profile is required");
            if (!o.Profile.StartsWith("CAPFORGE.Run.", StringComparison.Ordinal) || o.Profile.Length > 64)
                throw new ArgumentException("refusing a profile name not created by CAPFORGE");
            if (o.ProcStart) return o;
            if (o.Sweep)
            {
                if (string.IsNullOrEmpty(o.LeaseDir)) throw new ArgumentException("--lease-dir is required for --sweep");
                return o;
            }
            if (o.Cleanup || o.GrantOnly) return o;
            if (string.IsNullOrEmpty(o.StatusPath) || string.IsNullOrEmpty(o.Cwd) || string.IsNullOrEmpty(o.App) ||
                o.CommandLine == null || o.TimeoutMs == 0)
                throw new ArgumentException("--status, --cwd, --app, --cmdline-b64 and --timeout-ms are required");
            if (o.MaxProcesses == 0) throw new ArgumentException("--max-processes must be at least 1");
            return o;
        }

        private static int RunMode(Options o, Status status)
        {
            IntPtr sid = IntPtr.Zero;
            IntPtr job = IntPtr.Zero;
            bool profileCreated = false;
            var granted = new List<string>();
            int exitCode = EXIT_HELPER_FAILED;
            bool started = false;
            bool timedOut = false;
            try
            {
                if (!string.IsNullOrEmpty(o.LeaseDir))
                {
                    string leaseError = Lease.RecordHelper(o.LeaseDir, o.Profile);
                    if (leaseError != null)
                        throw new SandboxException("lease", "cannot record this run in its lease: " + leaseError, 0);
                    status.Write("stage", "lease", "recorded", "#true");
                }
                int hr = Native.CreateAppContainerProfile(o.Profile, o.Profile, "CAPFORGE per-run sandbox",
                    IntPtr.Zero, 0, out sid);
                if (hr != 0)
                    throw new SandboxException("profile",
                        "CreateAppContainerProfile failed (HRESULT 0x" + hr.ToString("x8") + ")", hr);
                profileCreated = true;
                string sidString = SidToString(sid);
                status.Write("stage", "profile", "sid", sidString);

                var identity = new SecurityIdentifier(sidString);
                foreach (var g in o.Grants)
                {
                    // Read-only access that Windows already gives every AppContainer (System32, Program Files) needs no
                    // ACL change, and those files usually belong to TrustedInstaller, so we could not change it anyway.
                    bool skipped = false;
                    AclLock.Run(delegate
                    {
                        if (!g.Value && AllAppPackagesCanRead(g.Key))
                        {
                            skipped = true;
                            return;
                        }
                        // Record the path before changing its ACL, so a failure halfway through the change is still
                        // undone by the cleanup below.
                        granted.Add(g.Key);
                        Grant(g.Key, identity, g.Value);
                    });
                    if (skipped)
                    {
                        status.Write("stage", "grant", "path", g.Key, "mode", "ro", "via", "ALL APPLICATION PACKAGES");
                        continue;
                    }
                    status.Write("stage", "grant", "path", g.Key, "mode", g.Value ? "rw" : "ro", "via", "run SID");
                }

                job = CreateLimitedJob(o);
                status.Write("stage", "job", "maxProcesses", "#" + o.MaxProcesses,
                    "memoryBytes", "#" + o.MemoryBytes, "cpuSeconds", "#" + o.CpuSeconds);

                PROCESS_INFORMATION pi = Launch(o, sid);
                try
                {
                    if (!Native.AssignProcessToJobObject(job, pi.hProcess))
                    {
                        int err = Marshal.GetLastWin32Error();
                        Native.TerminateProcess(pi.hProcess, 1);
                        throw new SandboxException("assign", "AssignProcessToJobObject failed", err);
                    }
                    started = true;
                    status.Write("stage", "started", "pid", "#" + pi.dwProcessId, "network", o.Network ? "#true" : "#false");
                    if (Native.ResumeThread(pi.hThread) == 0xFFFFFFFF)
                    {
                        int err = Marshal.GetLastWin32Error();
                        Native.TerminateJobObject(job, 1);
                        throw new SandboxException("resume", "ResumeThread failed", err);
                    }
                    if (Native.WaitForSingleObject(pi.hProcess, o.TimeoutMs) == WAIT_TIMEOUT)
                    {
                        timedOut = true;
                        Native.TerminateJobObject(job, 1);
                        Native.WaitForSingleObject(pi.hProcess, 10000);
                    }
                    uint code;
                    if (Native.GetExitCodeProcess(pi.hProcess, out code)) exitCode = unchecked((int)code);
                }
                finally
                {
                    Native.CloseHandle(pi.hThread);
                    Native.CloseHandle(pi.hProcess);
                }
            }
            catch (SandboxException e)
            {
                status.Write("stage", "error", "at", e.Stage, "message", e.Message, "win32", "#" + e.Win32);
            }
            catch (Exception e)
            {
                status.Write("stage", "error", "at", "helper", "message", e.GetType().Name + ": " + e.Message,
                    "win32", "#0");
            }
            finally
            {
                // Kill anything the target left behind, then undo the grants and drop the per-run profile.
                if (job != IntPtr.Zero)
                {
                    Native.TerminateJobObject(job, 1);
                    Native.CloseHandle(job);
                }
                var cleanupErrors = new List<string>();
                if (sid != IntPtr.Zero)
                {
                    SecurityIdentifier identity = null;
                    try
                    {
                        identity = new SecurityIdentifier(Program.SidToString(sid));
                    }
                    catch (Exception e)
                    {
                        cleanupErrors.Add("sid: " + e.Message);
                    }
                    if (identity != null)
                        foreach (string p in granted)
                        {
                            try
                            {
                                AclLock.Run(delegate { Revoke(p, identity); });
                            }
                            catch (Exception e)
                            {
                                cleanupErrors.Add(p + ": " + e.Message);
                            }
                        }
                    Native.FreeSid(sid);
                }
                if (profileCreated)
                {
                    int hr = Native.DeleteAppContainerProfile(o.Profile);
                    if (hr != 0 && !Program.ProfileAlreadyGone(hr)) cleanupErrors.Add("DeleteAppContainerProfile HRESULT 0x" + hr.ToString("x8"));
                }
                status.Write("stage", "finished", "started", started ? "#true" : "#false", "exitCode", "#" + exitCode,
                    "timedOut", timedOut ? "#true" : "#false", "cleanup", cleanupErrors.Count == 0 ? "done" : "partial",
                    "cleanupErrors", string.Join("; ", cleanupErrors.ToArray()));
            }
            return started ? exitCode : EXIT_HELPER_FAILED;
        }

        private static int CleanupMode(Options o)
        {
            IntPtr sid;
            int failures = 0;
            if (Native.DeriveAppContainerSidFromAppContainerName(o.Profile, out sid) == 0)
            {
                var identity = new SecurityIdentifier(Program.SidToString(sid));
                Native.FreeSid(sid);
                foreach (string p in o.Paths)
                {
                    try
                    {
                        if (File.Exists(p) || Directory.Exists(p))
                        {
                            string path = p;
                            AclLock.Run(delegate { Revoke(path, identity); });
                        }
                    }
                    catch (Exception e)
                    {
                        failures++;
                        Console.Error.WriteLine("capforge-winsandbox: cleanup of " + p + " failed: " + e.Message);
                    }
                }
            }
            Native.DeleteAppContainerProfile(o.Profile);
            return failures == 0 ? 0 : 1;
        }


        /** HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND) / ERROR_PATH_NOT_FOUND: the profile is already deleted. */
        internal static bool ProfileAlreadyGone(int hr)
        {
            return hr == unchecked((int)0x80070002) || hr == unchecked((int)0x80070003);
        }

        /// <summary>
        /// Test support: create the profile and apply the grants, then exit WITHOUT cleaning up, which leaves exactly
        /// what a call whose helper and Node process both died mid-call leaves behind. Not used by CAPFORGE itself.
        /// </summary>
        private static int GrantOnlyMode(Options o)
        {
            IntPtr sid;
            int hr = Native.CreateAppContainerProfile(o.Profile, o.Profile, "CAPFORGE per-run sandbox", IntPtr.Zero, 0,
                out sid);
            if (hr != 0)
            {
                Console.Error.WriteLine("capforge-winsandbox: CreateAppContainerProfile HRESULT 0x" + hr.ToString("x8"));
                return 1;
            }
            var identity = new SecurityIdentifier(SidToString(sid));
            Native.FreeSid(sid);
            foreach (var g in o.Grants)
            {
                var grant = g;
                AclLock.Run(delegate { Grant(grant.Key, identity, grant.Value); });
            }
            Console.Out.WriteLine(identity.Value);
            return 0;
        }

        private static int ProcStartMode(Options o)
        {
            bool exists;
            string start = ProcessIdentity.StartTime(o.ProcStartPid, out exists);
            if (!exists)
            {
                Console.Error.WriteLine("capforge-winsandbox: process " + o.ProcStartPid + " does not exist");
                return 1;
            }
            Console.Out.WriteLine(start);
            return 0;
        }

        internal static string SidToString(IntPtr sid)
        {
            IntPtr str;
            if (!Native.ConvertSidToStringSidW(sid, out str))
                throw new SandboxException("profile", "ConvertSidToStringSid failed", Marshal.GetLastWin32Error());
            try
            {
                return Marshal.PtrToStringUni(str);
            }
            finally
            {
                Native.LocalFree(str);
            }
        }

        private static readonly SecurityIdentifier AllApplicationPackages = new SecurityIdentifier("S-1-15-2-1");

        /** True when the path's DACL already allows ALL APPLICATION PACKAGES to read and execute it, with no deny ACE. */
        private static bool AllAppPackagesCanRead(string path)
        {
            AuthorizationRuleCollection rules;
            if (Directory.Exists(path))
                rules = Directory.GetAccessControl(path, AccessControlSections.Access)
                    .GetAccessRules(true, true, typeof(SecurityIdentifier));
            else if (File.Exists(path))
                rules = File.GetAccessControl(path, AccessControlSections.Access)
                    .GetAccessRules(true, true, typeof(SecurityIdentifier));
            else
                return false;
            const FileSystemRights needed = FileSystemRights.ReadAndExecute;
            FileSystemRights allowed = 0;
            foreach (FileSystemAccessRule rule in rules)
            {
                if (!AllApplicationPackages.Equals(rule.IdentityReference)) continue;
                if ((rule.PropagationFlags & PropagationFlags.InheritOnly) != 0) continue;
                if (rule.AccessControlType == AccessControlType.Deny) return false;
                allowed |= rule.FileSystemRights;
            }
            return (allowed & needed) == needed;
        }

        private static void Grant(string path, SecurityIdentifier identity, bool writable)
        {
            var rights = (writable ? FileSystemRights.Modify : FileSystemRights.ReadAndExecute) |
                         FileSystemRights.Synchronize;
            try
            {
                if (Directory.Exists(path))
                {
                    var sec = Directory.GetAccessControl(path, AccessControlSections.Access);
                    sec.AddAccessRule(new FileSystemAccessRule(identity, rights,
                        InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None,
                        AccessControlType.Allow));
                    Directory.SetAccessControl(path, sec);
                }
                else if (File.Exists(path))
                {
                    var sec = File.GetAccessControl(path, AccessControlSections.Access);
                    sec.AddAccessRule(new FileSystemAccessRule(identity, rights, AccessControlType.Allow));
                    File.SetAccessControl(path, sec);
                }
                else
                {
                    throw new SandboxException("grant", "path does not exist: " + path, 2);
                }
            }
            catch (SandboxException)
            {
                throw;
            }
            catch (Exception e)
            {
                throw new SandboxException("grant", "cannot grant the sandbox access to " + path + ": " + e.Message, 5);
            }
        }

        internal static void RevokeLocked(string path, SecurityIdentifier identity)
        {
            AclLock.Run(delegate { Revoke(path, identity); });
        }

        private static void Revoke(string path, SecurityIdentifier identity)
        {
            if (Directory.Exists(path))
            {
                var sec = Directory.GetAccessControl(path, AccessControlSections.Access);
                sec.PurgeAccessRules(identity);
                Directory.SetAccessControl(path, sec);
            }
            else if (File.Exists(path))
            {
                var sec = File.GetAccessControl(path, AccessControlSections.Access);
                sec.PurgeAccessRules(identity);
                File.SetAccessControl(path, sec);
            }
        }

        private static IntPtr CreateLimitedJob(Options o)
        {
            IntPtr job = Native.CreateJobObjectW(IntPtr.Zero, null);
            if (job == IntPtr.Zero)
                throw new SandboxException("job", "CreateJobObject failed", Marshal.GetLastWin32Error());
            var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_ACTIVE_PROCESS |
                                                    JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION;
            info.BasicLimitInformation.ActiveProcessLimit = o.MaxProcesses;
            if (o.MemoryBytes > 0)
            {
                info.BasicLimitInformation.LimitFlags |= JOB_OBJECT_LIMIT_PROCESS_MEMORY;
                info.ProcessMemoryLimit = new UIntPtr(o.MemoryBytes);
            }
            if (o.CpuSeconds > 0)
            {
                // User-mode CPU time for the whole job, in 100 ns units. Exceeding it terminates every process in it.
                info.BasicLimitInformation.LimitFlags |= JOB_OBJECT_LIMIT_JOB_TIME;
                info.BasicLimitInformation.PerJobUserTimeLimit = checked((long)o.CpuSeconds * 10000000L);
            }
            SetJobInfo(job, JobObjectExtendedLimitInformation, info);
            SetJobInfo(job, JobObjectBasicUIRestrictions, JOB_OBJECT_UILIMIT_ALL);
            return job;
        }

        private static void SetJobInfo<T>(IntPtr job, int infoClass, T value)
        {
            int size = Marshal.SizeOf(typeof(T));
            IntPtr p = Marshal.AllocHGlobal(size);
            try
            {
                Marshal.StructureToPtr(value, p, false);
                if (!Native.SetInformationJobObject(job, infoClass, p, (uint)size))
                    throw new SandboxException("job", "SetInformationJobObject(" + infoClass + ") failed",
                        Marshal.GetLastWin32Error());
            }
            finally
            {
                Marshal.FreeHGlobal(p);
            }
        }

        private static PROCESS_INFORMATION Launch(Options o, IntPtr appContainerSid)
        {
            var allocations = new List<IntPtr>();
            IntPtr attributeList = IntPtr.Zero;
            IntPtr capabilitySid = IntPtr.Zero;
            try
            {
                // Capabilities: none, except internetClient for operations that hold the network permission class.
                var caps = new SECURITY_CAPABILITIES();
                caps.AppContainerSid = appContainerSid;
                if (o.Network)
                {
                    if (!Native.ConvertStringSidToSidW(INTERNET_CLIENT_CAPABILITY, out capabilitySid))
                        throw new SandboxException("launch", "ConvertStringSidToSid failed", Marshal.GetLastWin32Error());
                    var sa = new SID_AND_ATTRIBUTES();
                    sa.Sid = capabilitySid;
                    sa.Attributes = SE_GROUP_ENABLED;
                    IntPtr capArray = Alloc(allocations, Marshal.SizeOf(typeof(SID_AND_ATTRIBUTES)));
                    Marshal.StructureToPtr(sa, capArray, false);
                    caps.Capabilities = capArray;
                    caps.CapabilityCount = 1;
                }
                IntPtr capsPtr = Alloc(allocations, Marshal.SizeOf(typeof(SECURITY_CAPABILITIES)));
                Marshal.StructureToPtr(caps, capsPtr, false);

                // Only our three standard handles are inherited, nothing else this process holds.
                var handles = new List<IntPtr>();
                foreach (int which in new[] { STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE })
                {
                    IntPtr h = Native.GetStdHandle(which);
                    if (h == IntPtr.Zero || h == new IntPtr(-1))
                        throw new SandboxException("launch", "standard handle " + which + " is not available", 6);
                    if (!Native.SetHandleInformation(h, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT))
                        throw new SandboxException("launch", "SetHandleInformation failed", Marshal.GetLastWin32Error());
                    if (!handles.Contains(h)) handles.Add(h);
                }
                IntPtr handleArray = Alloc(allocations, IntPtr.Size * handles.Count);
                for (int i = 0; i < handles.Count; i++) Marshal.WriteIntPtr(handleArray, i * IntPtr.Size, handles[i]);

                IntPtr size = IntPtr.Zero;
                Native.InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref size);
                attributeList = Marshal.AllocHGlobal(size);
                if (!Native.InitializeProcThreadAttributeList(attributeList, 2, 0, ref size))
                {
                    int err = Marshal.GetLastWin32Error();
                    Marshal.FreeHGlobal(attributeList);
                    attributeList = IntPtr.Zero;
                    throw new SandboxException("launch", "InitializeProcThreadAttributeList failed", err);
                }
                if (!Native.UpdateProcThreadAttribute(attributeList, 0,
                        new IntPtr(PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES), capsPtr,
                        new IntPtr(Marshal.SizeOf(typeof(SECURITY_CAPABILITIES))), IntPtr.Zero, IntPtr.Zero))
                    throw new SandboxException("launch", "UpdateProcThreadAttribute(SECURITY_CAPABILITIES) failed",
                        Marshal.GetLastWin32Error());
                if (!Native.UpdateProcThreadAttribute(attributeList, 0, new IntPtr(PROC_THREAD_ATTRIBUTE_HANDLE_LIST),
                        handleArray, new IntPtr(IntPtr.Size * handles.Count), IntPtr.Zero, IntPtr.Zero))
                    throw new SandboxException("launch", "UpdateProcThreadAttribute(HANDLE_LIST) failed",
                        Marshal.GetLastWin32Error());

                var si = new STARTUPINFOEX();
                si.StartupInfo.cb = Marshal.SizeOf(typeof(STARTUPINFOEX));
                si.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
                si.StartupInfo.hStdInput = Native.GetStdHandle(STD_INPUT_HANDLE);
                si.StartupInfo.hStdOutput = Native.GetStdHandle(STD_OUTPUT_HANDLE);
                si.StartupInfo.hStdError = Native.GetStdHandle(STD_ERROR_HANDLE);
                si.lpAttributeList = attributeList;

                PROCESS_INFORMATION pi;
                // The environment block is inherited from this helper, which the Node side starts with a minimal one.
                if (!Native.CreateProcessW(o.App, new StringBuilder(o.CommandLine), IntPtr.Zero, IntPtr.Zero, true,
                        EXTENDED_STARTUPINFO_PRESENT | CREATE_SUSPENDED | CREATE_NO_WINDOW, IntPtr.Zero, o.Cwd,
                        ref si, out pi))
                    throw new SandboxException("launch", "CreateProcess in the AppContainer failed",
                        Marshal.GetLastWin32Error());
                return pi;
            }
            finally
            {
                if (attributeList != IntPtr.Zero)
                {
                    Native.DeleteProcThreadAttributeList(attributeList);
                    Marshal.FreeHGlobal(attributeList);
                }
                foreach (IntPtr p in allocations) Marshal.FreeHGlobal(p);
                if (capabilitySid != IntPtr.Zero) Native.LocalFree(capabilitySid);
            }
        }

        private static IntPtr Alloc(List<IntPtr> allocations, int size)
        {
            IntPtr p = Marshal.AllocHGlobal(size);
            allocations.Add(p);
            return p;
        }
    }

    /// <summary>
    /// Serializes ACL read-modify-write operations across processes. GetNamedSecurityInfo + modify +
    /// SetNamedSecurityInfo is not atomic: two concurrent runs granting or revoking their own SIDs on the same file
    /// could otherwise overwrite each other's change. A named mutex is released by the OS when its owner dies; the
    /// next waiter receives AbandonedMutexException and owns the mutex, which is safe here because every change
    /// re-reads the current DACL.
    /// </summary>
    internal static class AclLock
    {
        private const int TimeoutMs = 120000;

        public static void Run(Action action)
        {
            Mutex mutex = Create();
            bool owned = false;
            try
            {
                try
                {
                    owned = mutex.WaitOne(TimeoutMs);
                }
                catch (AbandonedMutexException)
                {
                    owned = true;
                }
                if (!owned)
                    throw new SandboxException("acl-lock", "timed out waiting for the ACL mutex", 1460);
                action();
            }
            finally
            {
                if (owned) mutex.ReleaseMutex();
                mutex.Dispose();
            }
        }

        private static Mutex Create()
        {
            // Global\ covers other logon sessions (services, other users' sessions). Creating a global object needs
            // SeCreateGlobalPrivilege, which a standard user may lack outside its own session; then use Local\.
            try
            {
                return new Mutex(false, "Global\\CAPFORGE.WinSandbox.Acl.v1");
            }
            catch (Exception)
            {
                try
                {
                    return new Mutex(false, "Local\\CAPFORGE.WinSandbox.Acl.v1");
                }
                catch (UnauthorizedAccessException)
                {
                    // The mutex exists but was created by another user with a descriptor we cannot open. Fail closed.
                    throw new SandboxException("acl-lock", "cannot open the ACL mutex", 5);
                }
            }
        }
    }

    internal static class ProcessIdentity
    {
        private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
        private const uint STILL_ACTIVE = 259;
        private const int ERROR_ACCESS_DENIED = 5;

        /// <summary>
        /// Creation time (FILETIME as decimal string) of a live process. "" if it is alive but the time cannot be
        /// read. exists is false only when the process is known not to exist or to have exited.
        /// </summary>
        public static string StartTime(uint pid, out bool exists)
        {
            exists = true;
            if (pid == 0) { exists = false; return ""; }
            IntPtr h = Native.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (h == IntPtr.Zero)
            {
                // Only "invalid parameter" means no such pid; anything else (access denied) is treated as alive.
                if (Marshal.GetLastWin32Error() == 87) exists = false;
                return "";
            }
            try
            {
                uint code;
                if (Native.GetExitCodeProcess(h, out code) && code != STILL_ACTIVE)
                {
                    exists = false;
                    return "";
                }
                long created, exit, kernel, user;
                if (!Native.GetProcessTimes(h, out created, out exit, out kernel, out user)) return "";
                return created.ToString(System.Globalization.CultureInfo.InvariantCulture);
            }
            finally
            {
                Native.CloseHandle(h);
            }
        }

        /// <summary>True if the recorded process is still running and is the same process (creation time matches).</summary>
        public static bool SameAlive(uint pid, string recordedStart)
        {
            bool exists;
            string start = StartTime(pid, out exists);
            if (!exists) return false;
            if (string.IsNullOrEmpty(recordedStart) || string.IsNullOrEmpty(start)) return true;
            return start == recordedStart;
        }
    }

    /// <summary>Lease files written by the Node side (packages/engine/src/sandbox/windows-leases.ts).</summary>
    internal static class Lease
    {
        public static string PathFor(string leaseDir, string profile)
        {
            return Path.Combine(leaseDir, profile + ".json");
        }

        /// <summary>
        /// Add this helper's pid and creation time to the lease, before the profile is created. Returns an error
        /// message, or null on success. A missing lease means the Node side did not write one: refuse to run.
        /// </summary>
        public static string RecordHelper(string leaseDir, string profile)
        {
            string path = PathFor(leaseDir, profile);
            try
            {
                if (!File.Exists(path)) return "lease file " + path + " is missing";
                string text = File.ReadAllText(path, Encoding.UTF8);
                bool exists;
                string start = ProcessIdentity.StartTime((uint)System.Diagnostics.Process.GetCurrentProcess().Id, out exists);
                string updated = Json.SetNumber(text, "helperPid", System.Diagnostics.Process.GetCurrentProcess().Id);
                updated = Json.SetString(updated, "helperStart", start);
                string tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
                File.WriteAllText(tmp, updated, new UTF8Encoding(false));
                try
                {
                    if (File.Exists(path)) File.Replace(tmp, path, null);
                    else File.Move(tmp, path);
                }
                catch (Exception)
                {
                    try { File.Delete(tmp); } catch (Exception) { }
                    throw;
                }
                return null;
            }
            catch (Exception e)
            {
                return e.GetType().Name + ": " + e.Message;
            }
        }
    }

    /// <summary>Minimal JSON object editing for flat lease objects: replace or append top-level members.</summary>
    internal static class Json
    {
        public static string SetNumber(string obj, string key, long value)
        {
            return Set(obj, key, value.ToString(System.Globalization.CultureInfo.InvariantCulture));
        }

        public static string SetString(string obj, string key, string value)
        {
            return Set(obj, key, Status.Json(value));
        }

        public static string GetString(string obj, string key)
        {
            int v = FindValue(obj, key);
            if (v < 0 || v >= obj.Length || obj[v] != '"') return null;
            var sb = new StringBuilder();
            for (int i = v + 1; i < obj.Length; i++)
            {
                char c = obj[i];
                if (c == '"') return sb.ToString();
                if (c == '\\' && i + 1 < obj.Length)
                {
                    char n = obj[++i];
                    if (n == 'u' && i + 4 < obj.Length)
                    {
                        sb.Append((char)Convert.ToInt32(obj.Substring(i + 1, 4), 16));
                        i += 4;
                    }
                    else if (n == 'n') sb.Append('\n');
                    else if (n == 't') sb.Append('\t');
                    else if (n == 'r') sb.Append('\r');
                    else if (n == 'b') sb.Append('\b');
                    else if (n == 'f') sb.Append('\f');
                    else sb.Append(n);
                }
                else sb.Append(c);
            }
            return null;
        }

        public static string GetRaw(string obj, string key)
        {
            int v = FindValue(obj, key);
            if (v < 0) return null;
            int end = v;
            while (end < obj.Length && obj[end] != ',' && obj[end] != '}' && !char.IsWhiteSpace(obj[end])) end++;
            return obj.Substring(v, end - v);
        }

        public static List<string> GetStringArray(string obj, string key)
        {
            int v = FindValue(obj, key);
            if (v < 0 || obj[v] != '[') return null;
            var list = new List<string>();
            int i = v + 1;
            while (i < obj.Length)
            {
                while (i < obj.Length && (char.IsWhiteSpace(obj[i]) || obj[i] == ',')) i++;
                if (i >= obj.Length) return null;
                if (obj[i] == ']') return list;
                if (obj[i] != '"') return null;
                // parse one string starting at i
                var sb = new StringBuilder();
                i++;
                bool closed = false;
                for (; i < obj.Length; i++)
                {
                    char c = obj[i];
                    if (c == '"') { closed = true; i++; break; }
                    if (c == '\\' && i + 1 < obj.Length)
                    {
                        char n = obj[++i];
                        if (n == 'u' && i + 4 < obj.Length)
                        {
                            sb.Append((char)Convert.ToInt32(obj.Substring(i + 1, 4), 16));
                            i += 4;
                        }
                        else sb.Append(n == 'n' ? '\n' : n == 't' ? '\t' : n == 'r' ? '\r' : n);
                    }
                    else sb.Append(c);
                }
                if (!closed) return null;
                list.Add(sb.ToString());
            }
            return null;
        }

        private static string Set(string obj, string key, string rawValue)
        {
            int v = FindValue(obj, key);
            string member = Status.Json(key) + ": " + rawValue;
            if (v >= 0)
            {
                int end = ValueEnd(obj, v);
                return obj.Substring(0, v) + rawValue + obj.Substring(end);
            }
            int close = obj.LastIndexOf('}');
            if (close < 0) throw new FormatException("lease is not a JSON object");
            string head = obj.Substring(0, close).TrimEnd();
            string sep = head.EndsWith("{", StringComparison.Ordinal) ? "" : ",";
            return head + sep + "\n  " + member + "\n" + obj.Substring(close);
        }

        private static int ValueEnd(string obj, int v)
        {
            if (obj[v] == '"')
            {
                for (int i = v + 1; i < obj.Length; i++)
                {
                    if (obj[i] == '\\') { i++; continue; }
                    if (obj[i] == '"') return i + 1;
                }
                return obj.Length;
            }
            int end = v;
            while (end < obj.Length && obj[end] != ',' && obj[end] != '}' && !char.IsWhiteSpace(obj[end])) end++;
            return end;
        }

        /// <summary>Index of the value of a top-level key, or -1. Only scans top-level members.</summary>
        private static int FindValue(string obj, string key)
        {
            int i = 0;
            while (i < obj.Length && char.IsWhiteSpace(obj[i])) i++;
            if (i >= obj.Length || obj[i] != '{') return -1;
            i++;
            while (i < obj.Length)
            {
                while (i < obj.Length && (char.IsWhiteSpace(obj[i]) || obj[i] == ',')) i++;
                if (i >= obj.Length || obj[i] == '}') return -1;
                if (obj[i] != '"') return -1;
                int ks = i + 1;
                int ke = ks;
                while (ke < obj.Length && obj[ke] != '"') { if (obj[ke] == '\\') ke++; ke++; }
                string k = obj.Substring(ks, ke - ks);
                i = ke + 1;
                while (i < obj.Length && char.IsWhiteSpace(obj[i])) i++;
                if (i >= obj.Length || obj[i] != ':') return -1;
                i++;
                while (i < obj.Length && char.IsWhiteSpace(obj[i])) i++;
                if (k == key) return i;
                i = SkipValue(obj, i);
            }
            return -1;
        }

        private static int SkipValue(string obj, int i)
        {
            if (i >= obj.Length) return i;
            if (obj[i] == '"') return ValueEnd(obj, i);
            if (obj[i] == '[' || obj[i] == '{')
            {
                int depth = 0;
                for (; i < obj.Length; i++)
                {
                    char c = obj[i];
                    if (c == '"') { i = ValueEnd(obj, i) - 1; continue; }
                    if (c == '[' || c == '{') depth++;
                    else if (c == ']' || c == '}')
                    {
                        depth--;
                        if (depth == 0) return i + 1;
                    }
                }
                return i;
            }
            return ValueEnd(obj, i);
        }
    }

    /// <summary>Removes leftovers of crashed calls, using the lease files the Node side wrote before each call.</summary>
    internal static class Sweep
    {
        private static readonly Regex ProfilePattern = new Regex("^CAPFORGE\\.Run\\.[0-9a-f]{16}$");

        public static int Run(string leaseDir)
        {
            if (!Directory.Exists(leaseDir)) return 0;
            string[] files;
            try
            {
                files = Directory.GetFiles(leaseDir);
            }
            catch (Exception e)
            {
                Console.Error.WriteLine("capforge-winsandbox: cannot list " + leaseDir + ": " + e.Message);
                return 1;
            }
            Array.Sort(files, StringComparer.Ordinal);
            int failures = 0;
            foreach (string file in files)
            {
                string name = Path.GetFileName(file);
                if (name.StartsWith(".", StringComparison.Ordinal) && name.EndsWith(".tmp", StringComparison.Ordinal))
                {
                    // Temp file of an interrupted lease write. Remove it only if its writer is gone; the writer pid is
                    // not recorded, so use age: a write takes milliseconds, and an hour-old temp file is abandoned.
                    try
                    {
                        if (DateTime.UtcNow - File.GetLastWriteTimeUtc(file) > TimeSpan.FromHours(1)) File.Delete(file);
                    }
                    catch (Exception) { }
                    continue;
                }
                if (!name.EndsWith(".json", StringComparison.Ordinal) || name.StartsWith(".", StringComparison.Ordinal))
                    continue;
                string profile = name.Substring(0, name.Length - 5);
                try
                {
                    if (!SweepOne(file, profile)) failures++;
                }
                catch (Exception e)
                {
                    failures++;
                    Report("failed", profile, e.GetType().Name + ": " + e.Message);
                }
            }
            return failures == 0 ? 0 : 1;
        }

        private static bool SweepOne(string file, string profile)
        {
            string text;
            try
            {
                text = File.ReadAllText(file, Encoding.UTF8);
            }
            catch (FileNotFoundException)
            {
                return true; // removed by its owner or another sweep meanwhile
            }
            catch (DirectoryNotFoundException)
            {
                return true;
            }
            string recordedProfile = Json.GetString(text, "profileName");
            string ownerPidText = Json.GetRaw(text, "ownerPid");
            string ownerStart = Json.GetString(text, "ownerStart") ?? "";
            string scratch = Json.GetString(text, "scratchDir");
            string control = Json.GetString(text, "controlDir");
            List<string> paths = Json.GetStringArray(text, "grantedPaths");
            uint ownerPid;
            bool valid = ProfilePattern.IsMatch(profile) && recordedProfile == profile && paths != null &&
                         scratch != null && control != null &&
                         uint.TryParse(ownerPidText ?? "", System.Globalization.NumberStyles.None,
                             System.Globalization.CultureInfo.InvariantCulture, out ownerPid) &&
                         Json.GetRaw(text, "version") == "1";
            if (!valid)
            {
                Report("malformed", profile, "not a CAPFORGE lease; left untouched");
                return true;
            }
            uint.TryParse(ownerPidText, out ownerPid);

            if (ProcessIdentity.SameAlive(ownerPid, ownerStart))
            {
                Report("live", profile, "owner process " + ownerPid + " is running");
                return true;
            }
            string helperPidText = Json.GetRaw(text, "helperPid");
            uint helperPid;
            if (helperPidText != null && uint.TryParse(helperPidText, out helperPid))
            {
                if (ProcessIdentity.SameAlive(helperPid, Json.GetString(text, "helperStart") ?? ""))
                {
                    Report("live", profile, "helper process " + helperPid + " is running");
                    return true;
                }
            }
            else
            {
                // The helper had not recorded itself. It may still be starting (or running) after its Node owner died,
                // so look for a live helper whose command line names this profile. If that cannot be determined,
                // leave the lease alone.
                bool uncertain;
                if (HelperRunningFor(profile, out uncertain) || uncertain)
                {
                    Report("live", profile, uncertain ? "cannot tell whether a helper is running" : "a helper is running");
                    return true;
                }
            }

            var errors = new List<string>();
            IntPtr sid;
            int hr = Native.DeriveAppContainerSidFromAppContainerName(profile, out sid);
            if (hr == 0)
            {
                SecurityIdentifier identity = null;
                try
                {
                    identity = new SecurityIdentifier(Program.SidToString(sid));
                }
                catch (Exception e)
                {
                    errors.Add("sid: " + e.Message);
                }
                Native.FreeSid(sid);
                if (identity != null)
                {
                    foreach (string p in paths)
                    {
                        try
                        {
                            if (File.Exists(p) || Directory.Exists(p))
                            {
                                string path = p;
                                SecurityIdentifier id = identity;
                                Program.RevokeLocked(path, id);
                            }
                        }
                        catch (Exception e)
                        {
                            errors.Add(p + ": " + e.Message);
                        }
                    }
                }
            }
            else if (!Program.ProfileAlreadyGone(hr))
            {
                // The SID can still be derived after the profile was deleted; a failure here is unexpected.
                errors.Add("DeriveAppContainerSidFromAppContainerName HRESULT 0x" + hr.ToString("x8"));
            }
            int del = Native.DeleteAppContainerProfile(profile);
            if (del != 0 && !Program.ProfileAlreadyGone(del))
                errors.Add("DeleteAppContainerProfile HRESULT 0x" + del.ToString("x8"));
            RemoveOwnTempDir(scratch, "capforge-run-", errors);
            RemoveOwnTempDir(control, "capforge-ctl-", errors);
            if (errors.Count > 0)
            {
                Report("failed", profile, string.Join("; ", errors.ToArray()));
                return false;
            }
            File.Delete(file);
            Report("cleaned", profile, "");
            return true;
        }

        private static void RemoveOwnTempDir(string dir, string prefix, List<string> errors)
        {
            // Only directories that mkdtemp created for CAPFORGE are removed, never an arbitrary recorded path.
            string trimmed = dir.TrimEnd('\\', '/');
            string leaf = Path.GetFileName(trimmed);
            if (leaf == null || !leaf.StartsWith(prefix, StringComparison.Ordinal) || leaf.Length <= prefix.Length)
            {
                errors.Add(dir + ": not a CAPFORGE temporary directory; not removed");
                return;
            }
            try
            {
                if (Directory.Exists(trimmed)) Directory.Delete(trimmed, true);
            }
            catch (Exception e)
            {
                errors.Add(dir + ": " + e.Message);
            }
        }

        private static void Report(string state, string profile, string detail)
        {
            Console.Out.WriteLine("{\"lease\":" + Status.Json(state) + ",\"profile\":" + Status.Json(profile) +
                                  ",\"detail\":" + Status.Json(detail) + "}");
        }

        /// <summary>True if a running capforge-winsandbox helper has this profile on its command line.</summary>
        private static bool HelperRunningFor(string profile, out bool uncertain)
        {
            uncertain = false;
            var pids = new List<uint>();
            IntPtr snap = Native.CreateToolhelp32Snapshot(0x00000002, 0);
            if (snap == IntPtr.Zero || snap == new IntPtr(-1))
            {
                uncertain = true;
                return false;
            }
            try
            {
                var entry = new PROCESSENTRY32W();
                entry.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
                if (!Native.Process32FirstW(snap, ref entry))
                {
                    uncertain = true;
                    return false;
                }
                do
                {
                    string exe = entry.szExeFile ?? "";
                    if (exe.StartsWith("capforge-winsandbox", StringComparison.OrdinalIgnoreCase))
                        pids.Add(entry.th32ProcessID);
                } while (Native.Process32NextW(snap, ref entry));
            }
            finally
            {
                Native.CloseHandle(snap);
            }
            uint self = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
            foreach (uint pid in pids)
            {
                if (pid == self) continue;
                bool exists;
                ProcessIdentity.StartTime(pid, out exists);
                if (!exists) continue;
                string cmd = CommandLine(pid);
                if (cmd == null)
                {
                    uncertain = true;
                    continue;
                }
                if (cmd.IndexOf(profile, StringComparison.OrdinalIgnoreCase) >= 0) return true;
            }
            return false;
        }

        private static string CommandLine(uint pid)
        {
            IntPtr h = Native.OpenProcess(0x1000, false, pid);
            if (h == IntPtr.Zero) return null;
            IntPtr buf = IntPtr.Zero;
            try
            {
                int len;
                Native.NtQueryInformationProcess(h, 60, IntPtr.Zero, 0, out len);
                if (len <= 0) return null;
                buf = Marshal.AllocHGlobal(len);
                if (Native.NtQueryInformationProcess(h, 60, buf, len, out len) != 0) return null;
                var us = (UNICODE_STRING)Marshal.PtrToStructure(buf, typeof(UNICODE_STRING));
                if (us.Buffer == IntPtr.Zero) return "";
                return Marshal.PtrToStringUni(us.Buffer, us.Length / 2);
            }
            catch (Exception)
            {
                return null;
            }
            finally
            {
                if (buf != IntPtr.Zero) Marshal.FreeHGlobal(buf);
                Native.CloseHandle(h);
            }
        }
    }
}
