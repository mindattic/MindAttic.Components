namespace MindAttic.Components.Electron.Host;

/// <summary>
/// Marks a method as a host method clients call by <paramref name="name"/> (dotted lower camelCase with the
/// app's prefix, e.g. <c>gallery.items.rename</c>). Register its type with <c>app.MapHostMethods&lt;T&gt;()</c>.
/// </summary>
[AttributeUsage(AttributeTargets.Method, AllowMultiple = false, Inherited = true)]
public sealed class HostMethodAttribute(string name) : Attribute
{
    /// <summary>The JSON-RPC method name.</summary>
    public string Name { get; } = name;
}
