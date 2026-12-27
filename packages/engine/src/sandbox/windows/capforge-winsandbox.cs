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
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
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
        private const uint CREATE_UNICODE_ENVIRONMENT = 0x00000400;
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
            if (o.Cleanup) return CleanupMode(o);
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
                    default: throw new ArgumentException("unknown argument " + a);
                }
            }
            if (string.IsNullOrEmpty(o.Profile)) throw new ArgumentException("--profile is required");
            if (!o.Profile.StartsWith("CAPFORGE.Run.", StringComparison.Ordinal) || o.Profile.Length > 64)
                throw new ArgumentException("refusing a profile name not created by CAPFORGE");
            if (o.Cleanup) return o;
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
                    if (!g.Value && AllAppPackagesCanRead(g.Key))
                    {
                        status.Write("stage", "grant", "path", g.Key, "mode", "ro", "via", "ALL APPLICATION PACKAGES");
                        continue;
                    }
                    Grant(g.Key, identity, g.Value);
                    granted.Add(g.Key);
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
                        identity = new SecurityIdentifier(SidToString(sid));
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
                                Revoke(p, identity);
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
                    if (hr != 0) cleanupErrors.Add("DeleteAppContainerProfile HRESULT 0x" + hr.ToString("x8"));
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
                var identity = new SecurityIdentifier(SidToString(sid));
                Native.FreeSid(sid);
                foreach (string p in o.Paths)
                {
                    try
                    {
                        if (File.Exists(p) || Directory.Exists(p)) Revoke(p, identity);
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

        private static string SidToString(IntPtr sid)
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
                // The helper itself needs LOCALAPPDATA (without it, CreateProcess fails with error 203 while it sets
                // up the AppContainer), but the target does not. Give the target the helper's environment minus
                // LOCALAPPDATA, so it sees only the minimal Windows environment.
                IntPtr envBlock = BuildTargetEnvironment(allocations);
                if (!Native.CreateProcessW(o.App, new StringBuilder(o.CommandLine), IntPtr.Zero, IntPtr.Zero, true,
                        EXTENDED_STARTUPINFO_PRESENT | CREATE_SUSPENDED | CREATE_NO_WINDOW | CREATE_UNICODE_ENVIRONMENT,
                        envBlock, o.Cwd, ref si, out pi))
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

        /** The current process environment as a Unicode block, without LOCALAPPDATA. Sorted as Windows expects. */
        private static IntPtr BuildTargetEnvironment(List<IntPtr> allocations)
        {
            var entries = new List<string>();
            foreach (System.Collections.DictionaryEntry e in Environment.GetEnvironmentVariables())
            {
                string name = Convert.ToString(e.Key);
                if (string.Equals(name, "LOCALAPPDATA", StringComparison.OrdinalIgnoreCase)) continue;
                entries.Add(name + "=" + Convert.ToString(e.Value));
            }
            entries.Sort(StringComparer.OrdinalIgnoreCase);
            var sb = new StringBuilder();
            foreach (string entry in entries)
            {
                sb.Append(entry);
                sb.Append('\0');
            }
            sb.Append('\0');
            if (entries.Count == 0) sb.Append('\0');
            byte[] bytes = Encoding.Unicode.GetBytes(sb.ToString());
            IntPtr block = Alloc(allocations, bytes.Length);
            Marshal.Copy(bytes, 0, block, bytes.Length);
            return block;
        }

        private static IntPtr Alloc(List<IntPtr> allocations, int size)
        {
            IntPtr p = Marshal.AllocHGlobal(size);
            allocations.Add(p);
            return p;
        }
    }
}
