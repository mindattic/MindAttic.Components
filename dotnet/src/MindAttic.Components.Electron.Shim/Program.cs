using System.Diagnostics;
using System.Reflection;

namespace MindAttic.Components.Electron.Shim;

internal static class Program
{
    private const int ExitNoTarget = 2;
    private const int ExitStartFailed = 3;

    private static int Main(string[] args)
    {
        var target = typeof(Program).Assembly
            .GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(a => a.Key == "ShimTargetExe")?.Value;
        if (string.IsNullOrWhiteSpace(target))
        {
            Trace.TraceError("Electron.Shim: built without -p:ShimTargetExe=<App>.Electron.exe.");
            return ExitNoTarget;
        }

        var path = Path.Combine(AppContext.BaseDirectory, target);
        if (!File.Exists(path))
        {
            Trace.TraceError($"Electron.Shim: {path} not found.");
            return ExitNoTarget;
        }

        var start = new ProcessStartInfo(path)
        {
            UseShellExecute = false,
            WorkingDirectory = Environment.CurrentDirectory,
        };
        foreach (var arg in args)
            start.ArgumentList.Add(arg);

        try
        {
            using var _ = Process.Start(start);
            return 0;
        }
        catch (Exception ex)
        {
            Trace.TraceError($"Electron.Shim: could not start {path}: {ex.Message}");
            return ExitStartFailed;
        }
    }
}
