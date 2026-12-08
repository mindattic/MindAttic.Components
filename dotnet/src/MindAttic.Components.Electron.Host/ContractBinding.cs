using System.Reflection;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// Binds a methods interface that <c>mindattic-contract</c> generated (<c>&lt;App&gt;.Contract.g.cs</c>) to the host:
/// each interface method is answered under its <see cref="HostMethodAttribute"/> name by the implementation
/// registered in DI.
/// </summary>
public static class ContractBinding
{
    /// <summary>The JSON-RPC name of every method of <paramref name="methods"/>; throws when one has no [HostMethod].</summary>
    public static IReadOnlyDictionary<string, MethodInfo> MethodNames(Type methods)
    {
        ArgumentNullException.ThrowIfNull(methods);
        if (!methods.IsInterface)
        {
            throw new ArgumentException($"{methods.FullName} is not a contract methods interface.", nameof(methods));
        }

        var names = new Dictionary<string, MethodInfo>(StringComparer.Ordinal);
        foreach (var method in methods.GetMethods())
        {
            var attribute = method.GetCustomAttribute<HostMethodAttribute>()
                ?? throw new ArgumentException($"{methods.FullName}.{method.Name} has no [HostMethod] name.", nameof(methods));
            if (!names.TryAdd(attribute.Name, method))
            {
                throw new ArgumentException($"{methods.FullName} names {attribute.Name} twice.", nameof(methods));
            }
        }

        return names;
    }

    /// <summary>
    /// Maps every method of <typeparamref name="TMethods"/> by its [HostMethod] name. An implementation of
    /// <typeparamref name="TMethods"/> must be registered in DI; each call resolves it from the call's scope.
    /// </summary>
    public static MethodRegistry AddContract<TMethods>(this MethodRegistry registry, IServiceProvider services)
        where TMethods : class
    {
        ArgumentNullException.ThrowIfNull(registry);
        ArgumentNullException.ThrowIfNull(services);
        MethodNames(typeof(TMethods));
        if (services.GetService<IServiceProviderIsService>()?.IsService(typeof(TMethods)) == false)
        {
            throw new InvalidOperationException(
                $"Register an implementation of {typeof(TMethods).FullName} in DI before adding its contract.");
        }

        return registry.MapHostMethods<TMethods>();
    }

    /// <summary>Maps the contract <typeparamref name="TMethods"/> on a built app.</summary>
    public static WebApplication AddContract<TMethods>(this WebApplication app)
        where TMethods : class
    {
        ArgumentNullException.ThrowIfNull(app);
        app.Services.GetRequiredService<MethodRegistry>().AddContract<TMethods>(app.Services);
        return app;
    }

    /// <summary>
    /// Registers <typeparamref name="TImplementation"/> as <typeparamref name="TMethods"/> (scoped) and maps the
    /// contract when <c>MapElectronHost</c> runs.
    /// </summary>
    public static WebApplicationBuilder AddContract<TMethods, TImplementation>(this WebApplicationBuilder builder)
        where TMethods : class
        where TImplementation : class, TMethods
    {
        ArgumentNullException.ThrowIfNull(builder);
        MethodNames(typeof(TMethods));
        builder.Services.AddScoped<TMethods, TImplementation>();
        builder.Services.AddSingleton(new ContractRegistration((registry, services) => registry.AddContract<TMethods>(services)));
        return builder;
    }

    internal static void MapRegistered(MethodRegistry registry, IServiceProvider services)
    {
        foreach (var registration in services.GetServices<ContractRegistration>())
        {
            registration.Map(registry, services);
        }
    }
}

/// <summary>A contract added on the builder, mapped once the app is built.</summary>
internal sealed record ContractRegistration(Action<MethodRegistry, IServiceProvider> Map);
