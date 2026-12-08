using MindAttic.Log;
using MindAttic.Log.Extensions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Serilog;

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

    /// <summary>The property every row carries when <see cref="ElectronHostOptions.LogComponent"/> is set.</summary>
    public const string ComponentProperty = "Component";

    internal static void Add(IServiceCollection services, ElectronHostOptions options)
    {
        var log = new MindAtticLogOptions
        {
            Application = options.AppName,
            DbPath = options.LogDbPath ?? DefaultDbPath(options.AppName),
        };
        var configuration = new LoggerConfiguration().WriteToMindAtticLog(log);
        if (!string.IsNullOrWhiteSpace(options.LogComponent))
        {
            configuration.Enrich.WithProperty(ComponentProperty, options.LogComponent);
        }

        var logger = configuration.CreateLogger();
        services.AddLogging(logging =>
        {
            if (!options.KeepAppProviders)
            {
                logging.ClearProviders();
            }

            logging.AddSerilog(logger, dispose: true);
        });
    }
}
