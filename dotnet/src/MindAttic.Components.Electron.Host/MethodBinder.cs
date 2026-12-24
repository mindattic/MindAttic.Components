using System.Collections;
using System.Reflection;
using System.Runtime.ExceptionServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;
using Microsoft.Extensions.DependencyInjection;

namespace MindAttic.Components.Electron.Host;

/// <summary>The serializer settings every host message uses: camelCase, strict names, nullable and required respected.</summary>
public static class HostJson
{
    /// <summary>
    /// The options params bind with and results serialize with. Read-only from the start, so
    /// <see cref="JsonSerializerOptions.GetTypeInfo(Type)"/> returns configured metadata even before anything has
    /// been serialized with them.
    /// </summary>
    public static JsonSerializerOptions Options { get; } = Create();

    private static JsonSerializerOptions Create()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            PropertyNameCaseInsensitive = false,
            RespectNullableAnnotations = true,
            RespectRequiredConstructorParameters = true,
            Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
        };
        options.MakeReadOnly(populateMissingResolver: true);
        return options;
    }
}

/// <summary>Params that do not bind: names each bad field and what was wrong (answered as -32602).</summary>
internal sealed class ParamsBindingException(IReadOnlyList<string> fields, string message) : Exception(message)
{
    public IReadOnlyList<string> Fields { get; } = fields;
}

/// <summary>Turns a .NET method into a <see cref="HostMethodHandler"/> with System.Text.Json binding.</summary>
internal static class MethodBinder
{
    public static HostMethodHandler Bind(MethodInfo method, Func<IServiceProvider, object?> target, IServiceProvider root)
    {
        var isService = root.GetService<IServiceProviderIsService>();
        var parameters = method.GetParameters();
        var kinds = parameters.Select(p => KindOf(p, isService)).ToArray();
        var values = parameters.Where((_, i) => kinds[i] == Kind.Value).ToArray();
        // Worked out here, once: NullabilityInfoContext isn't thread-safe, and calls run at the same time.
        var nullability = new NullabilityInfoContext();
        var nullable = parameters.Select(p => IsNullable(p, nullability)).ToArray();
        var wholeObject = values.Length == 1 && IsObjectType(values[0].ParameterType);

        return async (context, json) =>
        {
            var args = new object?[parameters.Length];
            var problems = new List<(string Field, string Problem)>();
            for (var i = 0; i < parameters.Length; i++)
            {
                var parameter = parameters[i];
                args[i] = kinds[i] switch
                {
                    Kind.Cancellation => context.CancellationToken,
                    Kind.Context => context,
                    Kind.Session => context.Session,
                    Kind.Service => context.Services.GetRequiredService(parameter.ParameterType),
                    _ when wholeObject => BindObject(json, parameter.ParameterType, problems),
                    _ => BindNamed(json, parameter, nullable[i], problems),
                };
            }

            if (problems.Count > 0)
            {
                throw new ParamsBindingException(
                    [.. problems.Select(p => p.Field).Distinct()],
                    string.Join("; ", problems.Select(p => $"{p.Field} {p.Problem}")) + ".");
            }

            object? returned;
            try
            {
                returned = method.Invoke(target(context.Services), args);
            }
            catch (TargetInvocationException ex) when (ex.InnerException is not null)
            {
                ExceptionDispatchInfo.Capture(ex.InnerException).Throw();
                throw;
            }

            var result = await Unwrap(returned);
            return result is null ? null : JsonSerializer.SerializeToNode(result, result.GetType(), HostJson.Options);
        };
    }

    private static async ValueTask<object?> Unwrap(object? returned)
    {
        switch (returned)
        {
            case Task task:
                await task;
                return ResultOf(task);
            case ValueTask valueTask:
                await valueTask;
                return null;
            case not null when IsGenericValueTask(returned.GetType()):
                var asTask = (Task)returned.GetType().GetMethod(nameof(ValueTask<int>.AsTask))!.Invoke(returned, null)!;
                await asTask;
                return ResultOf(asTask);
            default:
                return returned;
        }
    }

    private static object? ResultOf(Task task)
    {
        var type = task.GetType();
        if (!type.IsGenericType)
        {
            return null;
        }

        var result = type.GetProperty(nameof(Task<int>.Result))!.GetValue(task);
        return result?.GetType().FullName == "System.Threading.Tasks.VoidTaskResult" ? null : result;
    }

    private static bool IsGenericValueTask(Type type) =>
        type.IsGenericType && type.GetGenericTypeDefinition() == typeof(ValueTask<>);

    private static object? BindObject(JsonObject json, Type type, List<(string, string)> problems)
    {
        var info = HostJson.Options.GetTypeInfo(type);
        var requiredByConstructor = RequiredConstructorParameters(info);
        var before = problems.Count;

        foreach (var property in info.Properties)
        {
            if (!json.TryGetPropertyValue(property.Name, out var value))
            {
                if (property.IsRequired || requiredByConstructor.Contains(property.Name))
                {
                    problems.Add((property.Name, "is required"));
                }

                continue;
            }

            if (value is null)
            {
                if (!property.IsSetNullable)
                {
                    problems.Add((property.Name, "must not be null"));
                }

                continue;
            }

            if (!Fits(value, property.PropertyType))
            {
                problems.Add((property.Name, "must be " + Describe(property.PropertyType)));
            }
        }

        if (problems.Count > before)
        {
            return null;
        }

        try
        {
            return json.Deserialize(type, HostJson.Options);
        }
        catch (JsonException ex)
        {
            problems.Add((FieldOf(ex.Path), "is not valid"));
            return null;
        }
    }

    private static object? BindNamed(JsonObject json, ParameterInfo parameter, bool nullable, List<(string, string)> problems)
    {
        var name = JsonNamingPolicy.CamelCase.ConvertName(parameter.Name!);
        if (!json.TryGetPropertyValue(name, out var value))
        {
            if (parameter.HasDefaultValue)
            {
                return parameter.DefaultValue;
            }

            if (!nullable)
            {
                problems.Add((name, "is required"));
            }

            return null;
        }

        if (value is null)
        {
            if (!nullable)
            {
                problems.Add((name, "must not be null"));
            }

            return null;
        }

        try
        {
            return value.Deserialize(parameter.ParameterType, HostJson.Options);
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException or NotSupportedException)
        {
            problems.Add((name, "must be " + Describe(parameter.ParameterType)));
            return null;
        }
    }

    private static bool Fits(JsonNode value, Type type)
    {
        try
        {
            value.Deserialize(type, HostJson.Options);
            return true;
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException or NotSupportedException)
        {
            return false;
        }
    }

    private static HashSet<string> RequiredConstructorParameters(JsonTypeInfo info)
    {
        var names = new HashSet<string>(StringComparer.Ordinal);
        if (info.ConstructorAttributeProvider is not ConstructorInfo constructor)
        {
            return names;
        }

        foreach (var parameter in constructor.GetParameters())
        {
            if (!parameter.HasDefaultValue)
            {
                names.Add(JsonNamingPolicy.CamelCase.ConvertName(parameter.Name!));
            }
        }

        return names;
    }

    private static bool IsNullable(ParameterInfo parameter, NullabilityInfoContext nullability) =>
        parameter.ParameterType.IsValueType
            ? Nullable.GetUnderlyingType(parameter.ParameterType) is not null
            : nullability.Create(parameter).WriteState != NullabilityState.NotNull;

    private static string FieldOf(string? path) =>
        string.IsNullOrEmpty(path) ? "params" : path.TrimStart('$', '.').Split('.', '[')[0];

    private static string Describe(Type type)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        if (type == typeof(string) || type == typeof(char) || type == typeof(Guid) || type.IsEnum
            || type == typeof(DateTime) || type == typeof(DateTimeOffset) || type == typeof(TimeSpan)
            || type == typeof(DateOnly) || type == typeof(TimeOnly) || type == typeof(Uri))
        {
            return "a string";
        }

        if (type == typeof(bool))
        {
            return "true or false";
        }

        if (type.IsPrimitive || type == typeof(decimal))
        {
            return "a number";
        }

        return typeof(IEnumerable).IsAssignableFrom(type) && !typeof(IDictionary).IsAssignableFrom(type)
            ? "an array"
            : "an object";
    }

    private static bool IsObjectType(Type type) => Describe(type) == "an object";

    private static Kind KindOf(ParameterInfo parameter, IServiceProviderIsService? isService)
    {
        var type = parameter.ParameterType;
        if (type == typeof(CancellationToken))
        {
            return Kind.Cancellation;
        }

        if (type == typeof(HostCallContext))
        {
            return Kind.Context;
        }

        if (type == typeof(HostSession))
        {
            return Kind.Session;
        }

        if (isService?.IsService(type) == true)
        {
            return Kind.Service;
        }

        return Kind.Value;
    }

    private enum Kind
    {
        Value,
        Cancellation,
        Context,
        Session,
        Service,
    }
}
