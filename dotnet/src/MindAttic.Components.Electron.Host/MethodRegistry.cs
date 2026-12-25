using System.Diagnostics.CodeAnalysis;
using System.Reflection;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;

namespace MindAttic.Components.Electron.Host;

/// <summary>A bound host method: runs with the call's context and its params object, returns the result.</summary>
internal delegate ValueTask<JsonNode?> HostMethodHandler(HostCallContext context, JsonObject parameters);

/// <summary>
/// The methods this host answers (PROTOCOL.md section 4): <see cref="MapMethod"/> handlers and the
/// <see cref="HostMethodAttribute"/> methods of types added with <see cref="MapHostMethods"/>.
/// </summary>
public sealed class MethodRegistry(IServiceProvider services)
{
    private static readonly string[] ReservedPrefixes = ["session.", "state.", "host.", "event.", "$/"];

    private readonly Dictionary<string, HostMethodHandler> _handlers = new(StringComparer.Ordinal);
    private readonly Lock _gate = new();

    /// <summary>Every registered method name.</summary>
    public IReadOnlyCollection<string> Names
    {
        get
        {
            lock (_gate)
            {
                return [.. _handlers.Keys];
            }
        }
    }

    /// <summary>True when <paramref name="name"/> is registered.</summary>
    public bool Contains(string name)
    {
        lock (_gate)
        {
            return _handlers.ContainsKey(name);
        }
    }

    /// <summary>
    /// Registers <paramref name="handler"/> as <paramref name="name"/>. Its parameters bind from the call: a
    /// <see cref="CancellationToken"/>, the <see cref="HostCallContext"/> or <see cref="HostSession"/>, services from
    /// DI, and either one object that the whole params object binds to or params properties by name.
    /// </summary>
    public MethodRegistry MapMethod(string name, Delegate handler)
    {
        ArgumentNullException.ThrowIfNull(handler);
        CheckAppName(name);
        var target = handler.Target;
        Add(name, MethodBinder.Bind(handler.Method, _ => target, services));
        return this;
    }

    /// <summary>Registers every <see cref="HostMethodAttribute"/> method of <paramref name="type"/>.</summary>
    public MethodRegistry MapHostMethods(Type type)
    {
        ArgumentNullException.ThrowIfNull(type);
        var found = false;
        foreach (var method in type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static))
        {
            if (method.GetCustomAttribute<HostMethodAttribute>() is not { } attribute)
            {
                continue;
            }

            CheckAppName(attribute.Name);
            Func<IServiceProvider, object?> target = method.IsStatic
                ? _ => null
                : scope => ActivatorUtilities.GetServiceOrCreateInstance(scope, type);
            Add(attribute.Name, MethodBinder.Bind(method, target, services));
            found = true;
        }

        if (!found)
        {
            throw new ArgumentException($"{type.FullName} has no [HostMethod] methods.", nameof(type));
        }

        return this;
    }

    /// <summary>Registers every <see cref="HostMethodAttribute"/> method of <typeparamref name="T"/>.</summary>
    public MethodRegistry MapHostMethods<T>() => MapHostMethods(typeof(T));

    internal void MapBuiltIn(string name, HostMethodHandler handler) => Add(name, handler);

    internal bool TryGet(string name, [NotNullWhen(true)] out HostMethodHandler? handler)
    {
        lock (_gate)
        {
            return _handlers.TryGetValue(name, out handler);
        }
    }

    private void Add(string name, HostMethodHandler handler)
    {
        lock (_gate)
        {
            if (!_handlers.TryAdd(name, handler))
            {
                throw new InvalidOperationException($"The host method {name} is already registered.");
            }
        }
    }

    private static void CheckAppName(string name)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        if (ReservedPrefixes.Any(prefix => name.StartsWith(prefix, StringComparison.Ordinal)))
        {
            throw new ArgumentException($"{name} uses a prefix the protocol reserves ({string.Join(", ", ReservedPrefixes)}).", nameof(name));
        }
    }
}

/// <summary>A typed JSON-RPC error a host method throws; the client receives its code, message and data.</summary>
public sealed class HostMethodException : Exception
{
    /// <summary>An error with a wire <paramref name="code"/> (see <see cref="JsonRpcErrorCodes"/>; apps use 2000 up).</summary>
    public HostMethodException(int code, string message, object? data = null)
        : base(message)
    {
        Code = code;
        ErrorData = data;
    }

    /// <summary>The wire error code.</summary>
    public int Code { get; }

    /// <summary>The error's <c>data</c>; never a secret, token or stack trace.</summary>
    public object? ErrorData { get; }
}

/// <summary><c>app.MapMethod(...)</c> and <c>app.MapHostMethods&lt;T&gt;()</c>.</summary>
public static class HostMethodExtensions
{
    /// <summary>Registers a delegate as the host method <paramref name="name"/>.</summary>
    public static WebApplication MapMethod(this WebApplication app, string name, Delegate handler)
    {
        ArgumentNullException.ThrowIfNull(app);
        app.Services.GetRequiredService<MethodRegistry>().MapMethod(name, handler);
        return app;
    }

    /// <summary>Registers every [HostMethod] method of <typeparamref name="T"/>, resolved per call from DI.</summary>
    public static WebApplication MapHostMethods<T>(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);
        app.Services.GetRequiredService<MethodRegistry>().MapHostMethods<T>();
        return app;
    }
}
