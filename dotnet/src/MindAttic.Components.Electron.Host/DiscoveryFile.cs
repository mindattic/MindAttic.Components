using System.Diagnostics;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// The discovery files Main finds a running host by (PROTOCOL.md 2.3): <c>uihost.json</c> (port, pid, token hash,
/// protocol) and the user-only <c>uihost.token</c>, both under <c>%LOCALAPPDATA%\MindAttic\&lt;App&gt;</c>.
/// </summary>
public sealed class DiscoveryFile(IElectronHostInfo info, LaunchToken token, ILogger<DiscoveryFile> logger)
{
    /// <summary>The discovery file's name.</summary>
    public const string FileName = "uihost.json";

    /// <summary>The token file's name.</summary>
    public const string TokenFileName = "uihost.token";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    /// <summary>The folder both files live in.</summary>
    public string Directory { get; } = System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MindAttic", info.AppName);

    /// <summary>The full path of <c>uihost.json</c>.</summary>
    public string Path => System.IO.Path.Combine(Directory, FileName);

    /// <summary>The full path of <c>uihost.token</c>.</summary>
    public string TokenPath => System.IO.Path.Combine(Directory, TokenFileName);

    /// <summary>The <c>uihost.json</c> content this host writes.</summary>
    public DiscoveryDocument Document => new(
        HostProtocol.Version,
        HostProtocol.MinVersion,
        info.HostName,
        info.HostVersion,
        info.Pid,
        info.StartedAt.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ", System.Globalization.CultureInfo.InvariantCulture),
        info.Port,
        info.Path,
        info.Epoch,
        token.Hash);

    /// <summary>
    /// Writes the token file, then the discovery file, each atomically (temp file, then rename over). A file left
    /// by a dead host is replaced; a live host's file is replaced with a warning, since this host is the newer one.
    /// </summary>
    public void Write()
    {
        var document = JsonSerializer.SerializeToUtf8Bytes(Document, Json);
        System.IO.Directory.CreateDirectory(Directory);
        WarnIfLiveHostOwnsFile();

        WriteAtomically(TokenPath, Encoding.UTF8.GetBytes(token.Value), userOnly: true);
        WriteAtomically(Path, document, userOnly: false);
        logger.LogInformation("Discovery file written: {Path} (port {Port}, pid {Pid})", Path, info.Port, info.Pid);
    }

    /// <summary>Deletes both files, only when the discovery file still names this process.</summary>
    public void Delete()
    {
        var existing = TryRead(Path);
        if (existing is null || existing.Pid != info.Pid)
        {
            return;
        }

        TryDelete(TokenPath);
        TryDelete(Path);
        logger.LogInformation("Discovery file removed: {Path}", Path);
    }

    /// <summary>Reads a discovery file, or null when it is missing or unparsable.</summary>
    public static DiscoveryDocument? TryRead(string path)
    {
        try
        {
            return File.Exists(path) ? JsonSerializer.Deserialize<DiscoveryDocument>(File.ReadAllBytes(path), Json) : null;
        }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private void WarnIfLiveHostOwnsFile()
    {
        var existing = TryRead(Path);
        if (existing is null || existing.Pid == info.Pid || !IsAlive(existing.Pid))
        {
            return;
        }

        logger.LogWarning(
            "Host pid {Pid} still owns {Path}; this host (pid {OwnPid}) replaces it as the discoverable one",
            existing.Pid, Path, info.Pid);
    }

    private static bool IsAlive(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);
            return !process.HasExited;
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
        {
            return false;
        }
    }

    private static void WriteAtomically(string path, byte[] content, bool userOnly)
    {
        var temp = path + ".tmp";
        TryDelete(temp);

        using (var stream = userOnly ? CreateUserOnly(temp) : new FileStream(temp, FileMode.CreateNew, FileAccess.Write))
        {
            stream.Write(content);
            stream.Flush(flushToDisk: true);
        }

        File.Move(temp, path, overwrite: true);
    }

    private static FileStream CreateUserOnly(string path)
    {
        if (OperatingSystem.IsWindows())
        {
            var security = new FileSecurity();
            security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
            security.AddAccessRule(new FileSystemAccessRule(
                WindowsIdentity.GetCurrent().User!, FileSystemRights.FullControl, AccessControlType.Allow));
            return new FileInfo(path).Create(
                FileMode.CreateNew, FileSystemRights.Write,FileShare.None, 4096, FileOptions.None, security);
        }

        return new FileStream(path, new FileStreamOptions
        {
            Mode = FileMode.CreateNew,
            Access = FileAccess.Write,
            UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite,
        });
    }

    private static void TryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }
}

/// <summary>The <c>uihost.json</c> fields (PROTOCOL.md 2.3).</summary>
public sealed record DiscoveryDocument(
    int ProtocolVersion,
    int MinProtocolVersion,
    string Host,
    string HostVersion,
    int Pid,
    string StartedAt,
    int Port,
    string Path,
    string Epoch,
    string TokenHash);

/// <summary>Writes the discovery files once Kestrel is listening and removes them when the app stops.</summary>
internal sealed class DiscoveryFileService(
    DiscoveryFile file,
    IElectronHostInfo info,
    IHostApplicationLifetime lifetime,
    ILogger<DiscoveryFileService> logger)
    : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (!info.IsPrimary)
        {
            return Task.CompletedTask;
        }

        lifetime.ApplicationStarted.Register(() => Run(file.Write, "write"));
        lifetime.ApplicationStopping.Register(() => Run(file.Delete, "remove"));
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private void Run(Action action, string verb)
    {
        try
        {
            action();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            logger.LogError(ex, "Could not {Verb} the discovery file {Path}", verb, file.Path);
        }
    }
}
