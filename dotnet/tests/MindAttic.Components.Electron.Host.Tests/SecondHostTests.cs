using System.Diagnostics;
using System.Reflection;
using NUnit.Framework;

namespace MindAttic.Components.Electron.Host.Tests;

/// <summary>
/// <see cref="ElectronHostOptions.SingleInstance"/> across real processes: the echo sample, whose Program.cs calls
/// <c>app.Run()</c> with no check of its own, started twice under one app name.
/// </summary>
[TestFixture]
public sealed class SecondHostTests
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    [Test]
    public async Task ASecondHostExitsZeroAndLeavesTheFirstRunning()
    {
        var appName = "SecondHostTests." + Guid.NewGuid().ToString("N");
        var folder = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MindAttic", appName);
        var discoveryPath = Path.Combine(folder, DiscoveryFile.FileName);
        using var first = Start(appName);
        try
        {
            _ = first.StandardOutput.ReadToEndAsync();
            _ = first.StandardError.ReadToEndAsync();
            var waited = Stopwatch.StartNew();
            while (DiscoveryFile.TryRead(discoveryPath) is null)
            {
                Assert.That(first.HasExited, Is.False, "the first host exited before it listened");
                Assert.That(waited.Elapsed, Is.LessThan(Timeout), "the first host never wrote its discovery file");
                await Task.Delay(50);
            }

            using var second = Start(appName);
            try
            {
                var output = second.StandardOutput.ReadToEndAsync();
                var error = second.StandardError.ReadToEndAsync();
                using var timeout = new CancellationTokenSource(Timeout);
                await second.WaitForExitAsync(timeout.Token);

                Assert.That(second.ExitCode, Is.Zero, await error);
                Assert.That(await output, Does.Contain("already running").And.Not.Contain("Now listening"));
            }
            finally
            {
                Kill(second);
            }

            Assert.That(first.HasExited, Is.False, "the first host stopped");
            Assert.That(DiscoveryFile.TryRead(discoveryPath)?.Pid, Is.EqualTo(first.Id), "the discovery file still names the first host");
        }
        finally
        {
            Kill(first);
            if (Directory.Exists(folder))
            {
                Directory.Delete(folder, recursive: true);
            }
        }
    }

    private static Process Start(string appName)
    {
        var dll = typeof(SecondHostTests).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .Single(a => a.Key == "EchoHostPath").Value!;
        var start = new ProcessStartInfo("dotnet")
        {
            ArgumentList = { dll, "--AppName", appName, "--SingleInstance", "true" },
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        start.Environment.Remove(ElectronHostExtensions.PortVariable);
        return Process.Start(start)!;
    }

    private static void Kill(Process process)
    {
        if (!process.HasExited)
        {
            process.Kill(entireProcessTree: true);
            process.WaitForExit();
        }
    }
}
