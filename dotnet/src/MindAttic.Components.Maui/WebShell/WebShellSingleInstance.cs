using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text.Json;
using MindAttic.Components.WebView2.Host;

namespace MindAttic.Components.Maui.WebShell;

/// <summary>
/// One running copy of an app per user, as the Electron kit's single-instance lock: the first launch holds a named mutex
/// and listens on a pipe; a later launch hands its command line and working folder to the first and should exit. The
/// first restores and focuses its window, hands a WebShellWindow's page the first link in its deep-link scheme (onDeepLink),
/// then runs the app's handler, on the UI thread it was acquired on.
/// </summary>
public sealed class WebShellSingleInstance : IDisposable
{
    private readonly Mutex _mutex;
    private readonly string _pipeName;
    private readonly SynchronizationContext _ui;
    private readonly Func<IWebShellWindow?> _getWindow;
    private readonly Action<IReadOnlyList<string>, string>? _onSecondInstance;
    private readonly CancellationTokenSource _stop = new();

    private WebShellSingleInstance(Mutex mutex, string pipeName, SynchronizationContext ui, Func<IWebShellWindow?> getWindow, Action<IReadOnlyList<string>, string>? onSecondInstance)
    {
        _mutex = mutex;
        _pipeName = pipeName;
        _ui = ui;
        _getWindow = getWindow;
        _onSecondInstance = onSecondInstance;
        _ = ListenAsync();
    }

    /// <summary>
    /// Takes the lock for <paramref name="appName"/>. Answers the held lock in the first launch (dispose it when the app
    /// ends); in a later one it hands this process's arguments to the first and answers null, and the app should exit.
    /// Call it on the UI thread (in the App's constructor or CreateWindow), before the window is shown.
    /// </summary>
    public static WebShellSingleInstance? Acquire(string appName, Func<IWebShellWindow?> getWindow, Action<IReadOnlyList<string>, string>? onSecondInstance = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(appName);
        ArgumentNullException.ThrowIfNull(getWindow);
        var ui = SynchronizationContext.Current ?? throw new InvalidOperationException("Acquire the single-instance lock on the UI thread.");
        var user = WindowsIdentity.GetCurrent().User?.Value ?? Environment.UserName;
        var app = string.Concat(appName.Select(c => char.IsLetterOrDigit(c) || c is '.' or '-' or '_' ? c : '_'));
        var name = $"MindAttic.WebShell.{app}.{user}";

        var mutex = new Mutex(initiallyOwned: false, $@"Local\{name}");
        bool first;
        try { first = mutex.WaitOne(TimeSpan.Zero); }
        catch (AbandonedMutexException) { first = true; }
        if (first) return new WebShellSingleInstance(mutex, name, ui, getWindow, onSecondInstance);

        mutex.Dispose();
        HandOver(name);
        return null;
    }

    private static void HandOver(string pipeName)
    {
        var message = new Message(Environment.GetCommandLineArgs().Skip(1).ToArray(), Environment.CurrentDirectory);
        // A launch the person started may bring a window forward; let the first copy's window take that from this one.
        AllowSetForegroundWindow(AsfwAny);
        try
        {
            using var pipe = new NamedPipeClientStream(".", pipeName, PipeDirection.Out, PipeOptions.CurrentUserOnly);
            pipe.Connect(TimeSpan.FromSeconds(3));
            JsonSerializer.Serialize(pipe, message);
        }
        catch (Exception ex) when (ex is TimeoutException or IOException or UnauthorizedAccessException)
        {
            // The first copy is starting or stopping; this launch still exits, as a second Electron launch does.
        }
    }

    private async Task ListenAsync()
    {
        while (!_stop.IsCancellationRequested)
        {
            try
            {
                await using var pipe = new NamedPipeServerStream(_pipeName, PipeDirection.In, 1, PipeTransmissionMode.Byte,
                    PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                await pipe.WaitForConnectionAsync(_stop.Token).ConfigureAwait(false);
                var message = await JsonSerializer.DeserializeAsync<Message>(pipe, cancellationToken: _stop.Token).ConfigureAwait(false);
                _ui.Post(_ =>
                {
                    var window = _getWindow();
                    window?.Activate();
                    if (window is WebShellWindow shell) shell.RouteDeepLinks(message?.Args ?? []);
                    _onSecondInstance?.Invoke(message?.Args ?? [], message?.WorkingDirectory ?? "");
                }, null);
            }
            catch (OperationCanceledException) { return; }
            catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException)
            {
                // A launch that went away mid-message; wait for the next.
            }
        }
    }

    /// <summary>Stops listening and frees the lock for the next launch.</summary>
    public void Dispose()
    {
        if (_stop.IsCancellationRequested) return;
        _stop.Cancel();
        try { _mutex.ReleaseMutex(); }
        catch (ApplicationException) { /* Not the acquiring thread: the lock frees when the handle closes. */ }
        _mutex.Dispose();
    }

    private const int AsfwAny = -1;

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool AllowSetForegroundWindow(int processId);

    private sealed record Message(string[] Args, string WorkingDirectory);
}
