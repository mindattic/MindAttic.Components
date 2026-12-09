namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// Restart and reconnect delays: capped exponential growth with symmetric jitter, the Electron kit's backoff
/// (electron-bridge's backoff.ts) with its defaults.
/// </summary>
public sealed record Backoff
{
    /// <summary>The delay before the first retry.</summary>
    public TimeSpan Initial { get; init; } = TimeSpan.FromMilliseconds(250);

    /// <summary>The cap on any one delay.</summary>
    public TimeSpan Max { get; init; } = TimeSpan.FromSeconds(10);

    /// <summary>The growth factor per attempt.</summary>
    public double Multiplier { get; init; } = 2;

    /// <summary>The fraction of each delay that is randomized, 0 to 1 (0.3 means 70% to 130%).</summary>
    public double Jitter { get; init; } = 0.3;

    /// <summary>The delay before retry <paramref name="attempt"/> (1-based); <paramref name="random"/> is in [0, 1).</summary>
    public TimeSpan Delay(int attempt, double random)
    {
        var max = Max.TotalMilliseconds;
        var grown = Math.Min(max, Initial.TotalMilliseconds * Math.Pow(Multiplier, Math.Max(0, attempt - 1)));
        var jitter = Math.Clamp(Jitter, 0, 1);
        return TimeSpan.FromMilliseconds(Math.Round(Math.Clamp(grown * (1 - jitter + 2 * jitter * random), 0, max)));
    }
}
