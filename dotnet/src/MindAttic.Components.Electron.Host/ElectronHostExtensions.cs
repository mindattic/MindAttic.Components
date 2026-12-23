using System.Globalization;
using System.Net;
using System.Reflection;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;

namespace MindAttic.Components.Electron.Host;

/// <summary>The one-line setup: <c>builder.AddElectronHost(...)</c>, then <c>app.MapElectronHost()</c>.</summary>
public static class ElectronHostExtensions
{
    /// <summary>The environment variable Main passes a fixed port in (PROTOCOL.md 2.1); absent or 0 picks one.</summary>
    public const string PortVariable = "MINDATTIC_UIHOST_PORT";

    /// <summary>
    /// Adds the Electron host: Kestrel listens on 127.0.0.1 only, on <see cref="ElectronHostOptions.Port"/> or a
    /// free port, and <see cref="IElectronHostInfo"/> reports the port it resolved.
    /// </summary>
    public static WebApplicationBuilder AddElectronHost(
        this WebApplicationBuilder builder,
        Action<ElectronHostOptions>? configure = null)
    {
        ArgumentNullException.ThrowIfNull(builder);

        var options = new ElectronHostOptions();
        configure?.Invoke(options);
        ApplyDefaults(options, builder.Environment.ApplicationName);

        var guard = SingleInstanceGuard.Acquire(options);
        var port = guard.IsPrimary ? options.Port : 0;
        builder.WebHost.ConfigureKestrel(kestrel => kestrel.Listen(IPAddress.Loopback, port));

        builder.Services.AddSingleton(options);
        builder.Services.AddSingleton(guard);
        if (guard.IsPrimary)
        {
            builder.Services.AddHostedService<SingleInstanceService>();
        }
        else
        {
            builder.Services.AddSingleton<IHost, SecondHost>();
        }

        builder.Services.AddSingleton<IElectronHostInfo, ElectronHostInfo>();
        builder.Services.AddSingleton(LaunchToken.FromEnvironmentOrNew());
        builder.Services.AddSingleton<DiscoveryFile>();
        builder.Services.AddHostedService<DiscoveryFileService>();
        builder.Services.AddSingleton<HostSessions>();
        builder.Services.AddSingleton<BridgeSessionTokens>();
        builder.Services.AddSingleton<IBridgeSessionIssuer>(sp => sp.GetRequiredService<BridgeSessionTokens>());
        builder.Services.AddSingleton<MethodRegistry>();
        builder.Services.AddScoped<HostCallContextAccessor>();
        builder.Services.AddScoped<IHostCallContextAccessor>(sp => sp.GetRequiredService<HostCallContextAccessor>());
        builder.Services.AddSingleton<StateStore>();
        builder.Services.AddSingleton<IElectronState>(sp => sp.GetRequiredService<StateStore>());
        builder.Services.AddSingleton<ResumeBuffer>();
        builder.Services.AddSingleton<PatchPublisher>();
        builder.Services.AddSingleton<IElectronEvents, ElectronEvents>();
        builder.Services.AddSingleton<ElectronMain>();
        builder.Services.AddSingleton<IElectronMain>(sp => sp.GetRequiredService<ElectronMain>());
        builder.Services.AddSingleton<IElectronMedia, ElectronMedia>();
        builder.Services.AddSingleton<HostLifetime>();
        builder.Services.AddSingleton<IElectronHostLifetime>(sp => sp.GetRequiredService<HostLifetime>());
        builder.Services.AddHostedService(sp => sp.GetRequiredService<HostLifetime>());
        builder.Services.TryAddSingleton(TimeProvider.System);
        builder.Services.AddHostedService<IdleExitService>();
        if (options.UseMindAtticLog)
        {
            HostLogging.Add(builder.Services, options);
        }

        return builder;
    }

    /// <summary>Turns on WebSockets and maps the host's socket endpoint at <see cref="ElectronHostOptions.Path"/>.</summary>
    public static WebApplication MapElectronHost(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);

        var options = app.Services.GetRequiredService<ElectronHostOptions>();
        var services = app.Services;
        var registry = services.GetRequiredService<MethodRegistry>();
        var store = services.GetRequiredService<StateStore>();
        var info = services.GetRequiredService<IElectronHostInfo>();
        StateMethods.Map(registry, store, info);
        ResumeMethod.Map(registry, store, services.GetRequiredService<ResumeBuffer>(), info);
        BuiltInMethods.Map(registry, info, services.GetRequiredService<HostLifetime>());
        ContractBinding.MapRegistered(registry, services);
        services.GetRequiredService<PatchPublisher>();

        app.UseWebSockets();
        HostSocketEndpoint.Map(app, options);
        if (options.BrowserSessions is { Enabled: true, MapEndpoint: true })
        {
            BridgeSessionEndpoint.Map(app, options);
        }

        return app;
    }

    private static void ApplyDefaults(ElectronHostOptions options, string applicationName)
    {
        var entry = Assembly.GetEntryAssembly();
        var entryName = entry?.GetName().Name ?? applicationName;

        if (string.IsNullOrWhiteSpace(options.HostName))
        {
            options.HostName = entryName;
        }

        if (string.IsNullOrWhiteSpace(options.AppName))
        {
            options.AppName = entryName.EndsWith(".UiHost", StringComparison.OrdinalIgnoreCase)
                ? entryName[..^".UiHost".Length]
                : entryName;
        }

        if (string.IsNullOrWhiteSpace(options.HostVersion))
        {
            var informational = entry?.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
            options.HostVersion = informational?.Split('+')[0] ?? entry?.GetName().Version?.ToString(3) ?? "0.0.0";
        }

        if (options.Port == 0
            && int.TryParse(Environment.GetEnvironmentVariable(PortVariable), NumberStyles.None, CultureInfo.InvariantCulture, out var port)
            && port is > 0 and <= IPEndPoint.MaxPort)
        {
            options.Port = port;
        }

        if (options.Port is < 0 or > IPEndPoint.MaxPort)
        {
            throw new ArgumentOutOfRangeException(nameof(options), options.Port, "The Electron host port must be 0 to 65535.");
        }

        if (options.IdleExitAfter is { } idle && idle <= TimeSpan.Zero)
        {
            throw new ArgumentOutOfRangeException(nameof(options), idle, "IdleExitAfter must be positive, or null for never.");
        }

        if (options.Main.DefaultTimeout <= TimeSpan.Zero
            || options.Main.ConnectTimeout < TimeSpan.Zero
            || options.Main.Timeouts.Values.Any(limit => limit <= TimeSpan.Zero))
        {
            throw new ArgumentOutOfRangeException(nameof(options), "Main's request timeouts must be positive.");
        }

        if (!options.Path.StartsWith('/'))
        {
            options.Path = "/" + options.Path;
        }

        var sessions = options.BrowserSessions;
        if (string.IsNullOrWhiteSpace(sessions.Path))
        {
            sessions.Path = options.Path.TrimEnd('/') + "/session";
        }
        else if (!sessions.Path.StartsWith('/'))
        {
            sessions.Path = "/" + sessions.Path;
        }

        if (sessions.TokenLifetime <= TimeSpan.Zero)
        {
            throw new ArgumentOutOfRangeException(nameof(options), sessions.TokenLifetime, "BrowserSessions.TokenLifetime must be positive.");
        }
    }
}
