using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace MindAttic.Components.Bridge.Client;

/// <summary>What a discovery file says of a listening host (PROTOCOL.md 2.3), with the socket path filled in.</summary>
public sealed record HostEndpoint(string Host, string HostVersion, int Pid, int Port, string Path, string Epoch, string TokenHash)
{
    /// <summary>The loopback address of the host's socket.</summary>
    public Uri SocketUri => new($"ws://127.0.0.1:{Port}{Path}");
}

/// <summary>A current discovery file and its token, or why the host it names can't be reused. Neither holds the token in a public member.</summary>
public sealed class DiscoveryResult
{
    internal DiscoveryResult(HostEndpoint? endpoint, string? token, string? reason)
    {
        Endpoint = endpoint;
        Token = token;
        Reason = reason;
    }

    /// <summary>The host, when the files are current.</summary>
    public HostEndpoint? Endpoint { get; }

    /// <summary>Why the files are stale.</summary>
    public string? Reason { get; }

    /// <summary>True when the files are current and the token matches.</summary>
    public bool Ok => Endpoint is not null && Token is not null;

    internal string? Token { get; }
}

/// <summary>Reads a host's discovery and token files and finds its exe, as the Electron kit's main process does (PROTOCOL.md 2.2 and 2.3).</summary>
public static class HostDiscovery
{
    /// <summary>The socket path of a host whose discovery file names none.</summary>
    public const string DefaultSocketPath = "/bridge";

    /// <summary><c>sha256:&lt;lowercase hex&gt;</c> of the token's UTF-8 bytes.</summary>
    public static string TokenHash(string token) =>
        $"sha256:{Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)))}";

    /// <summary>Constant-time comparison of two token hashes.</summary>
    public static bool HashesEqual(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    /// <summary>True when a process with this id is running.</summary>
    public static bool IsProcessAlive(int pid)
    {
        if (pid <= 0) return false;
        try
        {
            using var process = Process.GetProcessById(pid);
            return !process.HasExited;
        }
        catch (ArgumentException) { return false; }
        catch (InvalidOperationException) { return false; }
        catch (System.ComponentModel.Win32Exception) { return true; }
    }

    /// <summary>
    /// Reads the discovery file and the token file beside it. Stale when either is missing or malformed, the host's
    /// protocol range excludes this client's, its process is gone, or the token does not hash to <c>tokenHash</c>.
    /// </summary>
    public static DiscoveryResult Read(BackendOptions options) => Read(options.DiscoveryFolder, options.DiscoveryFileName, options.TokenFile);

    /// <summary>Reads <paramref name="discoveryFileName"/> and <paramref name="tokenFileName"/> in <paramref name="folder"/>.</summary>
    public static DiscoveryResult Read(string folder, string discoveryFileName, string tokenFileName)
    {
        static DiscoveryResult Stale(string reason) => new(null, null, reason);

        JsonElement file;
        try
        {
            using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(folder, discoveryFileName)));
            file = document.RootElement.Clone();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return Stale($"no readable {discoveryFileName}");
        }

        if (file.ValueKind != JsonValueKind.Object
            || !Int(file, "protocolVersion", out var max) || !Int(file, "minProtocolVersion", out var min)
            || !Int(file, "pid", out var pid) || !Int(file, "port", out var port) || port is <= 0 or >= 65536
            || !Text(file, "host", out var host) || !Text(file, "hostVersion", out var hostVersion)
            || !Text(file, "epoch", out var epoch) || !Text(file, "tokenHash", out var tokenHash))
            return Stale($"{discoveryFileName} is malformed");

        var path = DefaultSocketPath;
        if (file.TryGetProperty("path", out var pathValue) && pathValue.ValueKind != JsonValueKind.Null)
        {
            if (pathValue.ValueKind != JsonValueKind.String || !pathValue.GetString()!.StartsWith('/'))
                return Stale($"{discoveryFileName} is malformed");
            path = pathValue.GetString()!;
        }

        if (BridgeProtocol.Version < min || BridgeProtocol.Version > max)
            return Stale($"the host speaks protocol {min}-{max}, not {BridgeProtocol.Version}");
        if (!IsProcessAlive(pid))
            return Stale($"host pid {pid} is not running");

        string token;
        try
        {
            token = File.ReadAllText(Path.Combine(folder, tokenFileName));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return Stale($"no readable {tokenFileName}");
        }

        return HashesEqual(TokenHash(token), tokenHash)
            ? new(new HostEndpoint(host, hostVersion, pid, port, path, epoch, tokenHash), token, null)
            : Stale($"{tokenFileName} does not match tokenHash");
    }

    /// <summary>The first candidate that exists (a relative one from <paramref name="appFolder"/>); throws naming every path searched when none does.</summary>
    public static string LocateExe(IReadOnlyList<string> candidates, string appFolder)
    {
        var paths = candidates.Select(candidate => Path.GetFullPath(candidate, appFolder)).ToList();
        return paths.FirstOrDefault(File.Exists)
            ?? throw new FileNotFoundException(paths.Count == 0
                ? "No exe candidates were given for the host."
                : $"The host's exe was not found. Searched: {string.Join("; ", paths)}");
    }

    private static bool Int(JsonElement file, string name, out int value)
    {
        value = 0;
        return file.TryGetProperty(name, out var property) && property.ValueKind == JsonValueKind.Number && property.TryGetInt32(out value);
    }

    private static bool Text(JsonElement file, string name, out string value)
    {
        value = "";
        if (!file.TryGetProperty(name, out var property) || property.ValueKind != JsonValueKind.String) return false;
        value = property.GetString()!;
        return true;
    }
}
