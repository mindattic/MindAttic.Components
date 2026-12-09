using System.Globalization;
using System.Text.Json;
using Microsoft.JSInterop;

namespace MindAttic.Components.Maui;

/// <summary>
/// Where settings and the theme choice are kept, as SettingsStorage in the Electron Shell. MaLocalSettings keeps them
/// in the web view's localStorage; an app supplies its own to keep them in its host (e.g. through cmd.settings.set).
/// </summary>
public interface IMaSettings
{
    /// <summary>The setting's saved value as JSON text, or null when none is saved.</summary>
    ValueTask<string?> ReadAsync(string key);

    /// <summary>Saves the setting's value as JSON text.</summary>
    ValueTask WriteAsync(string key, string json);

    /// <summary>The saved theme choice ("system" or a theme's name), or null when none is saved.</summary>
    ValueTask<string?> ReadThemeAsync();

    /// <summary>Saves the theme choice.</summary>
    ValueTask WriteThemeAsync(string choice);
}

/// <summary>
/// Settings in the web view's localStorage under the Electron Shell's keys: a setting at "ma-settings.&lt;key&gt;",
/// the theme choice at the Tokens' themeStorageKey. The default store; dispose it with its owner.
/// </summary>
public sealed class MaLocalSettings(IJSRuntime js) : IMaSettings, IAsyncDisposable
{
    private readonly MaJsModule storage = new(js, "storage");

    /// <inheritdoc />
    public ValueTask<string?> ReadAsync(string key) => storage.InvokeAsync<string?>("readSetting", key);

    /// <inheritdoc />
    public ValueTask WriteAsync(string key, string json) => storage.InvokeVoidAsync("writeSetting", key, json);

    /// <inheritdoc />
    public ValueTask<string?> ReadThemeAsync() => storage.InvokeAsync<string?>("readTheme");

    /// <inheritdoc />
    public ValueTask WriteThemeAsync(string choice) => storage.InvokeVoidAsync("writeTheme", choice);

    /// <inheritdoc />
    public ValueTask DisposeAsync() => storage.DisposeAsync();
}

/// <summary>
/// An app's setting values, as the Electron Shell's settingsStore and useSetting: each contributed field's saved
/// value (its default until one is saved), validated and saved through an IMaSettings store. Every reader hears
/// Changed, so a component re-renders when another one sets a key. Make one per app and share it.
/// </summary>
public sealed class MaSettings(MaAppDefinition app, IMaSettings store)
{
    private readonly Dictionary<string, object?> values = [];
    private Task? loading;

    /// <summary>The store the values are kept in.</summary>
    public IMaSettings Store => store;

    /// <summary>The app's sections, in order.</summary>
    public IReadOnlyList<MaSettingsSection> Sections => app.Settings;

    /// <summary>Raised with the key after a setting is saved.</summary>
    public event Action<string>? Changed;

    /// <summary>Reads every field's saved value from the store, once; later calls wait for the first.</summary>
    public Task LoadAsync() => loading ??= LoadAllAsync();

    /// <summary>The setting's value: the saved one, else its default. Throws for a key no section has.</summary>
    public object? Get(string key) => values.TryGetValue(key, out var value) ? value : Field(key).Default;

    /// <summary>The setting's value as <typeparamref name="T"/>.</summary>
    public T Get<T>(string key) => (T)Get(key)!;

    /// <summary>Validates and saves the value; returns the error message, or null once saved.</summary>
    public async Task<string?> SetAsync(string key, object? value)
    {
        var field = Field(key);
        if (Error(field, value) is { } error) return error;
        values[key] = value;
        await store.WriteAsync(key, JsonSerializer.Serialize(value));
        Changed?.Invoke(key);
        return null;
    }

    /// <summary>The field's error for <paramref name="value"/>, or null when it is acceptable, as validateSetting.</summary>
    public static string? Error(MaSettingField field, object? value)
    {
        if (field.Required && (value is null || value is string text && string.IsNullOrWhiteSpace(text))) return $"{field.Label} is required.";
        if (field.Type == MaSettingType.Number)
        {
            if (value is not double number || double.IsNaN(number)) return $"{field.Label} must be a number.";
            if (number < field.Min) return $"{field.Label} must be at least {field.Min.Value.ToString(CultureInfo.CurrentCulture)}.";
            if (number > field.Max) return $"{field.Label} must be at most {field.Max.Value.ToString(CultureInfo.CurrentCulture)}.";
        }
        if (field.Type == MaSettingType.Enum && !field.Options.Any(option => Equals(option.Value, value)))
            return $"{field.Label} must be one of the listed choices.";
        return field.Validate?.Invoke(value);
    }

    private MaSettingField Field(string key) =>
        app.SettingFields.TryGetValue(key, out var field) ? field : throw new KeyNotFoundException($"No settings contribution has the key \"{key}\".");

    private async Task LoadAllAsync()
    {
        foreach (var field in app.SettingFields.Values)
        {
            if (await store.ReadAsync(field.Key) is not { } json) continue;
            try
            {
                values[field.Key] = field.Type switch
                {
                    MaSettingType.Number => JsonSerializer.Deserialize<double>(json),
                    MaSettingType.Boolean => JsonSerializer.Deserialize<bool>(json),
                    _ => JsonSerializer.Deserialize<string>(json),
                };
            }
            catch (JsonException)
            {
                // Unreadable: the default applies.
            }
        }
    }
}
