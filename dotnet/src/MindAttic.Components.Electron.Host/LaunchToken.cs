using System.Security.Cryptography;
using System.Text;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// The per-launch token clients prove in <c>session.hello</c> (PROTOCOL.md section 2). The token itself is never
/// exposed: code gets its <see cref="Hash"/> and checks a candidate with <see cref="Verify"/>.
/// </summary>
public sealed class LaunchToken
{
    /// <summary>The environment variable Main passes the token in (PROTOCOL.md 2.1).</summary>
    public const string EnvironmentVariable = "MINDATTIC_UIHOST_TOKEN";

    private readonly byte[] _digest;

    private LaunchToken(string value)
    {
        Value = value;
        _digest = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        Hash = "sha256:" + Convert.ToHexStringLower(_digest);
    }

    /// <summary><c>sha256:</c> and the lowercase hex SHA-256 of the token's UTF-8 bytes.</summary>
    public string Hash { get; }

    /// <summary>The token text; written only to the user-only token file.</summary>
    internal string Value { get; }

    /// <summary>
    /// The token from <see cref="EnvironmentVariable"/>, removed from this process's environment so child
    /// processes do not inherit it; a new random token when the variable is absent or empty.
    /// </summary>
    public static LaunchToken FromEnvironmentOrNew()
    {
        var value = Environment.GetEnvironmentVariable(EnvironmentVariable);
        Environment.SetEnvironmentVariable(EnvironmentVariable, null);
        return string.IsNullOrEmpty(value) ? Generate() : new LaunchToken(value);
    }

    /// <summary>A new token: 32 bytes from a cryptographic RNG, base64url without padding.</summary>
    public static LaunchToken Generate()
    {
        var bytes = RandomNumberGenerator.GetBytes(32);
        var text = Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        return new LaunchToken(text);
    }

    /// <summary>A token with a known value, for tests and fixtures.</summary>
    public static LaunchToken FromValue(string value)
    {
        ArgumentException.ThrowIfNullOrEmpty(value);
        return new LaunchToken(value);
    }

    /// <summary>The <see cref="Hash"/> form of any token text.</summary>
    public static string ComputeHash(string token)
    {
        ArgumentNullException.ThrowIfNull(token);
        return "sha256:" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    }

    /// <summary>True when <paramref name="candidate"/> is this token, compared in constant time.</summary>
    public bool Verify(string? candidate)
    {
        if (candidate is null)
        {
            return false;
        }

        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(candidate));
        return CryptographicOperations.FixedTimeEquals(digest, _digest);
    }

    /// <inheritdoc />
    public override string ToString() => Hash;
}
