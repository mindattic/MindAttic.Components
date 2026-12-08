using System.Collections.Concurrent;

namespace MindAttic.Components.Electron.Host;

/// <summary>A single-use browser session token and how long it stays valid (PROTOCOL.md section 2.5).</summary>
/// <param name="Token">The token text a browser sends in <c>session.hello</c>.</param>
/// <param name="ExpiresIn">How long the token can be redeemed.</param>
public sealed record BridgeSessionToken(string Token, TimeSpan ExpiresIn);

/// <summary>
/// Issues single-use bridge tokens for signed-in users. <c>POST /bridge/session</c> uses it for a same-origin
/// browser; a gateway in front of the host resolves it from DI and issues a token for the user it signed in.
/// Needs <see cref="BrowserSessionOptions.Enabled"/>.
/// </summary>
public interface IBridgeSessionIssuer
{
    /// <summary>
    /// A new token valid for one <c>session.hello</c> within <see cref="BrowserSessionOptions.TokenLifetime"/>;
    /// <paramref name="user"/> becomes the session's <see cref="HostSession.User"/>.
    /// </summary>
    /// <exception cref="InvalidOperationException">Browser sessions are not enabled.</exception>
    BridgeSessionToken Issue(string? user = null);
}

/// <summary>The outstanding single-use tokens, kept only as hashes until redeemed or expired.</summary>
public sealed class BridgeSessionTokens(ElectronHostOptions options, TimeProvider time) : IBridgeSessionIssuer
{
    private readonly ConcurrentDictionary<string, Pending> _pending = new(StringComparer.Ordinal);

    /// <inheritdoc />
    public BridgeSessionToken Issue(string? user = null)
    {
        var settings = options.BrowserSessions;
        if (!settings.Enabled)
        {
            throw new InvalidOperationException("Browser sessions are off; set ElectronHostOptions.BrowserSessions.Enabled.");
        }

        var now = time.GetUtcNow();
        foreach (var (hash, pending) in _pending)
        {
            if (pending.Expires <= now)
            {
                _pending.TryRemove(hash, out _);
            }
        }

        var token = LaunchToken.Generate();
        _pending[token.Hash] = new Pending(now + settings.TokenLifetime, user ?? "");
        return new BridgeSessionToken(token.Value, settings.TokenLifetime);
    }

    /// <summary>Spends <paramref name="candidate"/>: true, with its user, when it was issued and has not expired.</summary>
    internal bool TryRedeem(string? candidate, out string user)
    {
        user = "";
        if (!options.BrowserSessions.Enabled || string.IsNullOrEmpty(candidate)
            || !_pending.TryRemove(LaunchToken.ComputeHash(candidate), out var pending)
            || pending.Expires <= time.GetUtcNow())
        {
            return false;
        }

        user = pending.User;
        return true;
    }

    private sealed record Pending(DateTimeOffset Expires, string User);
}
