using MindAttic.Log.Extensions;
using Microsoft.Extensions.DependencyInjection;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// Sends the host's <c>ILogger</c> output to MindAttic.Log under the app's name. Host code never logs a token or a
/// call's params; failures carry a correlation id instead.
/// </summary>
public static class HostLogging
{
    /// <summary>The environment variable that overrides the MindAttic roaming root (as MindAttic.Vault reads it).</summary>
    public const string RoamingRootVariable = "MINDATTIC_VAULT_ROAMING_ROOT";

    /// <summary>
    /// MindAttic.Log's per-app database path, the one MindAttic.Vault's <c>VaultPaths.LoggingDbPath</c> gives:
    /// <c>&lt;roaming root&gt;\Logging\&lt;app&gt;\MindAttic.Log.db</c>, the roaming root being
    /// <see cref="RoamingRootVariable"/> when set, else <c>%APPDATA%\MindAttic</c>.
    /// </summary>
    public static string DefaultDbPath(string appName)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(appName);
        var root = Environment.GetEnvironmentVariable(RoamingRootVariable);
        if (string.IsNullOrWhiteSpace(root))
        {
            root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "MindAttic");
        }

        return Path.Combine(root, "Logging", appName, "MindAttic.Log.db");
    }

    internal static void Add(IServiceCollection services, ElectronHostOptions options) =>
        services.AddMindAtticLog(log =>
        {
            log.Application = options.AppName;
            log.DbPath = options.LogDbPath ?? DefaultDbPath(options.AppName);
        });
}
