using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// The local folders and files the Electron app's page may read (PROTOCOL.md section 4.2), for an app made with
/// <c>createApp({ approvedMedia: true })</c>. The page shows one with <c>mediaUrl(file)</c>; Main answers 404 for
/// anything not approved here. Never approve a path only because the page sent it: approve what the user picked in a
/// dialog this host or Main opened, or what the app already stores.
/// </summary>
public interface IElectronMedia
{
    /// <summary>
    /// Replaces the whole list. What it leaves out stops being served; empty lists close everything. The list is kept
    /// and sent again each time Main connects, also when this call fails because Main is not connected yet.
    /// </summary>
    /// <param name="folders">Absolute folders, each with everything below it. <c>\\server\share\...</c> works.</param>
    /// <param name="files">Absolute paths of single files whose folder is not approved, or null for none.</param>
    /// <param name="cancellationToken">Stops waiting for Main's answer; the list stays.</param>
    /// <returns>
    /// The paths Main did not approve: missing, unreachable, of the other kind, or not a plain absolute path. Call again
    /// when one is back. Empty when a later call replaced this list first.
    /// </returns>
    /// <exception cref="ElectronMainException">Main is not connected, disconnected, timed out or has no approved media.</exception>
    Task<IReadOnlyList<string>> ApproveAsync(
        IEnumerable<string> folders,
        IEnumerable<string>? files = null,
        CancellationToken cancellationToken = default);
}

internal sealed class ElectronMedia : IElectronMedia
{
    private const string Method = "main.media.set";

    private readonly Lock _gate = new();
    private readonly IElectronMain _main;
    private readonly ILogger<ElectronMedia> _logger;
    private ApprovedList? _list;

    public ElectronMedia(IElectronMain main, ILogger<ElectronMedia> logger)
    {
        _main = main;
        _logger = logger;
        main.Connected += (_, _) => _ = SendAgainAsync();
    }

    public Task<IReadOnlyList<string>> ApproveAsync(
        IEnumerable<string> folders,
        IEnumerable<string>? files,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(folders);
        string[] folderList = [.. folders];
        string[] fileList = [.. files ?? []];
        if (folderList.Contains(null) || fileList.Contains(null))
        {
            throw new ArgumentException("An approved path cannot be null.");
        }

        ApprovedList list;
        lock (_gate)
        {
            // Main ignores a lower revision than its last, so calls that overtake each other leave the newest list.
            list = _list = new ApprovedList((_list?.Revision ?? 0) + 1, folderList, fileList);
        }

        return SendAsync(list, cancellationToken);
    }

    private async Task<IReadOnlyList<string>> SendAsync(ApprovedList list, CancellationToken cancellationToken)
    {
        var answer = await _main.RequestAsync<Answer>(Method, list, cancellationToken: cancellationToken);
        return answer?.Refused ?? [];
    }

    private async Task SendAgainAsync()
    {
        ApprovedList? list;
        lock (_gate)
        {
            list = _list;
        }

        if (list is null)
        {
            return;
        }

        try
        {
            var refused = await SendAsync(list, CancellationToken.None);
            if (refused.Count > 0)
            {
                _logger.LogWarning("Main did not approve {Count} of the media paths sent when it connected", refused.Count);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "The approved media list could not be sent when Main connected");
        }
    }

    private sealed record ApprovedList(long Revision, IReadOnlyList<string> Folders, IReadOnlyList<string> Files);

    private sealed record Answer(IReadOnlyList<string>? Refused);
}
