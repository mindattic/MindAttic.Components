using System.Windows;
using MindAttic.Components.Wpf.WebShell;

namespace MindAttic.Components.WebShell.Sample;

/// <summary>
/// Shows a page bundle built with @mindattic/webview2-shell (the Electron Gallery's renderer, for one) in a
/// WebShellWindow. Usage: MindAttic.Components.WebShell.Sample &lt;bundle folder&gt; [--remote-debugging-port N].
/// </summary>
public static class Program
{
    [STAThread]
    public static int Main(string[] args)
    {
        var bundle = args.FirstOrDefault(a => !a.StartsWith("--", StringComparison.Ordinal));
        var portAt = Array.IndexOf(args, "--remote-debugging-port");
        int? port = portAt >= 0 && portAt + 1 < args.Length && int.TryParse(args[portAt + 1], out var p) ? p : null;
        if (bundle is null)
        {
            MessageBox.Show("Pass the folder of a built page bundle.", "WebShell Sample");
            return 2;
        }

        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        WebShellWindow? window = null;
        using var instance = WebShellSingleInstance.Acquire("MindAttic.Components.WebShell.Sample", () => window);
        if (instance is null) return 0;

        window = new WebShellWindow(new WebShellWindowOptions
        {
            BundleFolder = bundle,
            AppName = "MindAttic WebShell Sample",
            RemoteDebuggingPort = port,
            DevTools = true,
        });
        window.HostFailed += (_, ex) => MessageBox.Show(ex.Message, "WebView2 did not start");
        return app.Run(window);
    }
}
