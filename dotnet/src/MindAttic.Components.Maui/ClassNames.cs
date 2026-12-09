namespace MindAttic.Components.Maui;

/// <summary>Builds a class attribute as cx does in the React kit: the given names that are set, then the caller's own class.</summary>
internal static class ClassNames
{
    public static string Join(IReadOnlyDictionary<string, object>? attributes, params string?[] names)
    {
        var own = attributes is not null && attributes.TryGetValue("class", out var value) ? value?.ToString() : null;
        return string.Join(' ', names.Append(own).Where(name => !string.IsNullOrWhiteSpace(name)));
    }
}
