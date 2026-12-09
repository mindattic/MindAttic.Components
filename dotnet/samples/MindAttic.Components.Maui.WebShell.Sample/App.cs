using MindAttic.Components.Maui.WebShell;

namespace MindAttic.Components.Maui.WebShell.Sample;

/// <summary>
/// Usage: MindAttic.Components.Maui.WebShell.Sample &lt;bundle folder&gt; [--remote-debugging-port N]. A second launch
/// brings the first window forward and exits.
/// </summary>
public sealed class App : Application
{
    private readonly WebShellSingleInstance? _instance;
    private WebShellWindow? _window;

    public App()
    {
        _instance = WebShellSingleInstance.Acquire("MindAttic.Components.Maui.WebShell.Sample", () => _window);
        if (_instance is null) Environment.Exit(0);
    }

    protected override Window CreateWindow(IActivationState? activationState)
    {
        var args = Environment.GetCommandLineArgs().Skip(1).ToArray();
        var bundle = args.FirstOrDefault(a => !a.StartsWith("--", StringComparison.Ordinal))
            ?? Path.Combine(AppContext.BaseDirectory, "renderer");
        var portAt = Array.IndexOf(args, "--remote-debugging-port");
        int? port = portAt >= 0 && portAt + 1 < args.Length && int.TryParse(args[portAt + 1], out var p) ? p : null;

        _window = new WebShellWindow(new WebShellWindowOptions
        {
            BundleFolder = bundle,
            AppName = "MindAttic MAUI WebShell Sample",
            RemoteDebuggingPort = port,
            DevTools = true,
        });
        _window.Destroying += (_, _) => _instance?.Dispose();
        return _window;
    }
}
