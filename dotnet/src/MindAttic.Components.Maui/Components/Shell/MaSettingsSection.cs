using Microsoft.AspNetCore.Components;

namespace MindAttic.Components.Maui;

/// <summary>The input a setting takes, as SettingField's type in the Electron Shell.</summary>
public enum MaSettingType
{
    /// <summary>One line of text; the value is a string.</summary>
    String,

    /// <summary>Several lines of text; the value is a string.</summary>
    Text,

    /// <summary>A number in Min..Max; the value is a double.</summary>
    Number,

    /// <summary>A switch; the value is a bool.</summary>
    Boolean,

    /// <summary>One of Options; the value is the option's string value.</summary>
    Enum,
}

/// <summary>One of an enum setting's choices.</summary>
public sealed record MaSettingOption(string Value, string Label);

/// <summary>A setting, as SettingField: the value MaSettings keeps under Key and the row MaSettingsPage draws for it.</summary>
public sealed record MaSettingField
{
    /// <summary>Unique across every section; MaSettings reads it by this key.</summary>
    public required string Key { get; init; }

    public required string Label { get; init; }

    public string? Description { get; init; }

    public MaSettingType Type { get; init; } = MaSettingType.String;

    /// <summary>The value until one is saved: a string, double or bool, as Type says.</summary>
    public required object Default { get; init; }

    /// <summary>An empty value is an error.</summary>
    public bool Required { get; init; }

    public string? Placeholder { get; init; }

    public double? Min { get; init; }

    public double? Max { get; init; }

    public double? Step { get; init; }

    /// <summary>An enum setting's choices.</summary>
    public IReadOnlyList<MaSettingOption> Options { get; init; } = [];

    /// <summary>A message when the value is not acceptable, else null.</summary>
    public Func<object?, string?>? Validate { get; init; }
}

/// <summary>A section of the Settings page, as SettingsContribution: typed fields MaSettingsPage draws, a component, or both.</summary>
public sealed record MaSettingsSection : MaContribution
{
    public required string Title { get; init; }

    public string? Description { get; init; }

    public IReadOnlyList<MaSettingField> Fields { get; init; } = [];

    /// <summary>Drawn under the fields, e.g. MaThemeChoice.</summary>
    public RenderFragment? Component { get; init; }
}

/// <summary>Thrown by Define when two settings fields share a key, naming both sections and their sources.</summary>
public sealed class MaDuplicateSettingException(string key, string firstSection, string firstSource, string secondSection, string secondSource)
    : InvalidOperationException($"Duplicate setting key \"{key}\": in section \"{firstSection}\" from {firstSource} and in section \"{secondSection}\" from {secondSource}.");
