namespace MindAttic.Components.Maui;

/// <summary>An app as it describes itself, as AppConfig: its own contributions plus its plugins'.</summary>
public sealed record MaAppConfig : MaContributions
{
    /// <summary>The app's name, e.g. "Tickets"; errors name the app's own contributions by it.</summary>
    public required string Name { get; init; }

    /// <summary>The title bar text. Default: Name.</summary>
    public string? Title { get; init; }

    /// <summary>Plugins whose contributions merge in after the app's, in this order.</summary>
    public IReadOnlyList<MaShellPlugin> Plugins { get; init; } = [];

    /// <summary>
    /// The key map: more keys for commands, accelerator (Electron's grammar) to command id, any contributed command's
    /// or an area's "shell.area.&lt;id&gt;". A key takes its command's scope.
    /// </summary>
    public IReadOnlyDictionary<string, string> Shortcuts { get; init; } = new Dictionary<string, string>();
}

/// <summary>Thrown by Define when two contributions of one kind share an id, naming both sources.</summary>
public sealed class MaDuplicateContributionException(string kind, string id, string first, string second)
    : InvalidOperationException($"Duplicate {kind} id \"{id}\": contributed by {first} and by {second}.");

/// <summary>Thrown by Define when a page or panel names an area no contribution declares.</summary>
public sealed class MaUnknownAreaException(string kind, string id, string areaId, string source)
    : InvalidOperationException($"The {kind} contribution \"{id}\" from {source} names the area \"{areaId}\", which no contribution declares.");

/// <summary>
/// The defined app, as defineApp's AppDefinition: every source's contributions merged, each kind sorted by order and
/// then by contribution order, an area's pages and panels marked with its id and its pages' paths under its path.
/// MaShell renders it. Routes are the app's strings; the kit holds none.
/// </summary>
public sealed class MaAppDefinition
{
    private MaAppDefinition(string name, string title, IReadOnlyList<string> plugins)
    {
        Name = name;
        Title = title;
        Plugins = plugins;
    }

    public string Name { get; }

    public string Title { get; }

    /// <summary>The plugins' names, in merge order.</summary>
    public IReadOnlyList<string> Plugins { get; }

    /// <summary>The areas, without their pages and panels: those are in Pages and Panels with the area's id as AreaId.</summary>
    public IReadOnlyList<MaAreaContribution> Areas { get; private init; } = [];

    /// <summary>An area's pages have the area's path in front of their own.</summary>
    public IReadOnlyList<MaPageContribution> Pages { get; private init; } = [];

    public IReadOnlyList<MaPanelContribution> Panels { get; private init; } = [];

    public IReadOnlyList<MaStatusItemContribution> StatusItems { get; private init; } = [];

    /// <summary>The Settings page's sections, in order.</summary>
    public IReadOnlyList<MaSettingsSection> Settings { get; private init; } = [];

    /// <summary>Every section's fields by key.</summary>
    public IReadOnlyDictionary<string, MaSettingField> SettingFields { get; private init; } = new Dictionary<string, MaSettingField>();

    /// <summary>The contributed commands; MaCommandRegistry adds a "Go to &lt;title&gt;" command per area.</summary>
    public IReadOnlyList<MaCommand> Commands { get; private init; } = [];

    /// <summary>Every key: the areas' accelerators, the commands' and the key map's, in that order.</summary>
    public IReadOnlyList<MaShortcutBinding> Shortcuts { get; private init; } = [];

    /// <summary>The id of the command that switches to the area.</summary>
    public static string AreaCommandId(MaAreaContribution area) => $"shell.area.{area.Id}";

    /// <summary>
    /// Collects the app's and its plugins' contributions into one definition. Throws MaDuplicateContributionException
    /// when two contributions of one kind share an id, MaUnknownAreaException for a page or panel naming an undeclared
    /// area, MaDuplicateShortcutException when two keys claim one chord in one scope, MaUnknownCommandException for a
    /// key map entry naming no command, MaInvalidAcceleratorException for a key that does not parse and
    /// MaDuplicateSettingException when two settings fields share a key, so a clash
    /// fails startup instead of hiding a page or a key.
    /// </summary>
    public static MaAppDefinition Define(MaAppConfig config)
    {
        var sources = new List<(string Name, MaContributions Contributions)> { ($"app \"{config.Name}\"", config) };
        sources.AddRange(config.Plugins.Select(plugin => ($"plugin \"{plugin.Name}\"", (MaContributions)plugin)));
        var flat = sources.Select(source => (source.Name, Contributions: Flatten(source.Contributions))).ToList();

        var areas = Merge("areas", flat, c => c.Areas).ToList();
        var ids = areas.Select(area => area.Item.Id).ToHashSet();
        var pages = Merge("pages", flat, c => c.Pages).ToList();
        var panels = Merge("panels", flat, c => c.Panels).ToList();
        foreach (var (page, source) in pages) CheckArea(ids, "pages", page.Id, page.AreaId, source);
        foreach (var (panel, source) in panels) CheckArea(ids, "panels", panel.Id, panel.AreaId, source);
        var commands = Merge("commands", flat, c => c.Commands).Select(entry => entry.Item).ToList();
        var settings = Merge("settings", flat, c => c.Settings).ToList();
        var fields = new Dictionary<string, (MaSettingField Field, MaSettingsSection Section, string Source)>();
        foreach (var (section, source) in settings)
        {
            foreach (var field in section.Fields)
            {
                if (fields.TryGetValue(field.Key, out var earlier))
                    throw new MaDuplicateSettingException(field.Key, earlier.Section.Id, earlier.Source, section.Id, source);
                fields[field.Key] = (field, section, source);
            }
        }

        return new MaAppDefinition(config.Name, config.Title ?? config.Name, config.Plugins.Select(plugin => plugin.Name).ToList())
        {
            Commands = commands,
            Shortcuts = Bind(areas.Select(area => area.Item), commands, config.Shortcuts),
            Areas = areas.Select(area => area.Item with { Pages = [], Panels = [] }).ToList(),
            Pages = pages.Select(entry => UnderArea(entry.Item, areas.Select(area => area.Item))).ToList(),
            Panels = panels.Select(entry => entry.Item).ToList(),
            StatusItems = Merge("statusItems", flat, c => c.StatusItems).Select(entry => entry.Item).ToList(),
            Settings = settings.Select(entry => entry.Item).ToList(),
            SettingFields = fields.ToDictionary(pair => pair.Key, pair => pair.Value.Field),
        };
    }

    /// <summary>The area's route prefix: its path, or "/" + its id.</summary>
    public static string AreaPath(MaAreaContribution area) => $"/{string.Join('/', MaRouteLocation.Segments(area.Path ?? area.Id))}";

    /// <summary>The page's route pattern: its path, or "/" + its id.</summary>
    public static string PagePattern(MaPageContribution page) => page.Path ?? $"/{page.Id}";

    /// <summary>
    /// The location of a page with these params: <c>:name</c> segments of its pattern take their param (encoded); every
    /// other param goes in the query. Throws when a <c>:name</c> segment has no param.
    /// </summary>
    public static MaRouteLocation PageLocation(MaPageContribution page, IReadOnlyDictionary<string, string>? parameters = null)
    {
        parameters ??= new Dictionary<string, string>();
        var used = new HashSet<string>();
        var segments = MaRouteLocation.Segments(PagePattern(page)).Select(segment =>
        {
            if (!segment.StartsWith(':')) return segment;
            var name = segment[1..];
            if (!parameters.TryGetValue(name, out var value))
                throw new ArgumentException($"Page \"{page.Id}\" needs the param \"{name}\" ({PagePattern(page)}).", nameof(parameters));
            used.Add(name);
            return Uri.EscapeDataString(value);
        }).ToList();
        return new($"/{string.Join('/', segments)}", parameters.Where(pair => !used.Contains(pair.Key)).ToDictionary());
    }

    /// <summary>The path params of <paramref name="path"/> under <paramref name="pattern"/> ("/projects/:id"), or null when it does not match.</summary>
    public static Dictionary<string, string>? MatchPattern(string pattern, string path)
    {
        var want = MaRouteLocation.Segments(pattern);
        var have = MaRouteLocation.Segments(path);
        if (want.Length != have.Length) return null;
        var found = new Dictionary<string, string>();
        for (var index = 0; index < want.Length; index++)
        {
            if (want[index].StartsWith(':')) found[want[index][1..]] = Uri.UnescapeDataString(have[index]);
            else if (want[index] != have[index]) return null;
        }
        return found;
    }

    /// <summary>The id of the area a page or panel belongs to: its AreaId, else the first area; null in an app without areas.</summary>
    public string? AreaIdOf(string? areaId) => areaId ?? Areas.FirstOrDefault()?.Id;

    /// <summary>
    /// The first page (in order) whose pattern matches; "/" is the first sidebar page. With areas, "/" and an area's
    /// own path are that area's default page ("/" the first area's).
    /// </summary>
    public MaRoute Resolve(MaRouteLocation location)
    {
        var query = location.Query;
        MaAreaContribution? AreaOf(MaPageContribution page) => Areas.FirstOrDefault(area => area.Id == AreaIdOf(page.AreaId));
        var first = Areas.FirstOrDefault();
        if (location.Path == "/")
        {
            if (first is not null && !Pages.Any(page => PagePattern(page) == "/"))
                return new(location, AreaHome(first), first, query);
            var home = Pages.FirstOrDefault(page => PagePattern(page) == "/") ?? Pages.FirstOrDefault(page => page.Sidebar) ?? Pages.FirstOrDefault();
            return new(location, home, home is null ? null : AreaOf(home), query);
        }
        foreach (var page in Pages)
        {
            if (MatchPattern(PagePattern(page), location.Path) is not { } found) continue;
            var all = new Dictionary<string, string>(query);
            foreach (var pair in found) all[pair.Key] = pair.Value;
            return new(location, page, AreaOf(page), all);
        }
        if (Areas.FirstOrDefault(area => location.Path == AreaPath(area)) is { } exact)
            return new(location, AreaHome(exact), exact, query);
        var under = Areas.FirstOrDefault(area => location.Path.StartsWith($"{AreaPath(area)}/", StringComparison.Ordinal)) ?? first;
        return new(location, null, under, query);
    }

    /// <summary>The area's pages, in order.</summary>
    public IEnumerable<MaPageContribution> PagesIn(MaAreaContribution area) => Pages.Where(page => AreaIdOf(page.AreaId) == area.Id);

    /// <summary>The area's panels, in order.</summary>
    public IEnumerable<MaPanelContribution> PanelsIn(MaAreaContribution? area) =>
        Panels.Where(panel => area is null || AreaIdOf(panel.AreaId) == area.Id);

    private MaPageContribution? AreaHome(MaAreaContribution area)
    {
        var pages = PagesIn(area).ToList();
        return pages.FirstOrDefault(page => page.Id == area.DefaultPage)
            ?? pages.FirstOrDefault(page => PagePattern(page) == AreaPath(area))
            ?? pages.FirstOrDefault(page => page.Sidebar && !PagePattern(page).Contains(':'))
            ?? pages.FirstOrDefault();
    }

    private static MaContributions Flatten(MaContributions contributions) => new()
    {
        Areas = contributions.Areas,
        Pages = [.. contributions.Pages, .. contributions.Areas.SelectMany(area => area.Pages.Select(page => page with { AreaId = area.Id }))],
        Panels = [.. contributions.Panels, .. contributions.Areas.SelectMany(area => area.Panels.Select(panel => panel with { AreaId = area.Id }))],
        StatusItems = contributions.StatusItems,
        Commands = contributions.Commands,
        Settings = contributions.Settings,
    };

    private static IEnumerable<(T Item, string Source)> Merge<T>(
        string kind,
        IEnumerable<(string Name, MaContributions Contributions)> sources,
        Func<MaContributions, IReadOnlyList<T>> select)
        where T : MaContribution
    {
        var seen = new Dictionary<string, string>();
        var merged = new List<(T Item, string Source)>();
        foreach (var (name, contributions) in sources)
        {
            foreach (var item in select(contributions))
            {
                if (seen.TryGetValue(item.Id, out var earlier)) throw new MaDuplicateContributionException(kind, item.Id, earlier, name);
                seen[item.Id] = name;
                merged.Add((item, name));
            }
        }
        return merged.OrderBy(entry => entry.Item.Order);
    }

    private static List<MaShortcutBinding> Bind(IEnumerable<MaAreaContribution> areas, IReadOnlyList<MaCommand> commands, IReadOnlyDictionary<string, string> keyMap)
    {
        var areaKeys = areas.Select(area => (Id: AreaCommandId(area), area.Accelerator, Scope: "global", AllowInInputs: false)).ToList();
        var commandKeys = commands.Select(command => (command.Id, command.Accelerator, command.Scope, command.AllowInInputs)).ToList();
        var known = areaKeys.Concat(commandKeys).ToDictionary(entry => entry.Id);
        var mapped = keyMap.Select(pair => known.TryGetValue(pair.Value, out var target)
            ? target with { Accelerator = pair.Key }
            : throw new MaUnknownCommandException(pair.Key, pair.Value));

        var claimed = new Dictionary<(string Scope, string Chord), string>();
        var bindings = new List<MaShortcutBinding>();
        foreach (var (id, accelerator, scope, allowInInputs) in areaKeys.Concat(commandKeys).Concat(mapped))
        {
            if (accelerator is null) continue;
            var chord = (scope, MaAccelerator.Canonical(accelerator));
            if (claimed.TryGetValue(chord, out var earlier)) throw new MaDuplicateShortcutException(accelerator, scope, earlier, id);
            claimed[chord] = id;
            bindings.Add(new(id, accelerator, scope, allowInInputs));
        }
        return bindings;
    }

    private static void CheckArea(HashSet<string> areas, string kind, string id, string? areaId, string source)
    {
        if (areaId is not null && !areas.Contains(areaId)) throw new MaUnknownAreaException(kind, id, areaId, source);
    }

    private static MaPageContribution UnderArea(MaPageContribution page, IEnumerable<MaAreaContribution> areas)
    {
        if (page.AreaId is null || areas.FirstOrDefault(area => area.Id == page.AreaId) is not { } area) return page;
        var segments = MaRouteLocation.Segments(AreaPath(area)).Concat(MaRouteLocation.Segments(PagePattern(page)));
        return page with { Path = $"/{string.Join('/', segments)}" };
    }
}
