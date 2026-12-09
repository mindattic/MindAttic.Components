using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Routing;
using Microsoft.JSInterop;

namespace MindAttic.Components.Maui;

/// <summary>A location inside the app, as RouteLocation: the route path and its query.</summary>
/// <param name="Path">Leading "/", e.g. "/projects/42".</param>
/// <param name="Query">The query's names and values.</param>
public sealed record MaRouteLocation(string Path, IReadOnlyDictionary<string, string> Query)
{
    /// <summary>Splits "/a/b?x=1" into its path and query.</summary>
    public static MaRouteLocation Parse(string text)
    {
        var at = text.IndexOf('?');
        var rawPath = at < 0 ? text : text[..at];
        var query = new Dictionary<string, string>();
        if (at >= 0)
        {
            foreach (var pair in text[(at + 1)..].Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                var eq = pair.IndexOf('=');
                var name = Uri.UnescapeDataString((eq < 0 ? pair : pair[..eq]).Replace('+', ' '));
                query[name] = eq < 0 ? "" : Uri.UnescapeDataString(pair[(eq + 1)..].Replace('+', ' '));
            }
        }
        return new($"/{string.Join('/', Segments(rawPath))}", query);
    }

    /// <summary>"/a/b" plus { x: "1" } as "/a/b?x=1".</summary>
    public override string ToString() =>
        Query.Count == 0
            ? Path
            : $"{Path}?{string.Join('&', Query.Select(pair => $"{Uri.EscapeDataString(pair.Key)}={Uri.EscapeDataString(pair.Value)}"))}";

    /// <summary>The hash href of the location, e.g. "#/projects/42?tab=log", for links.</summary>
    public string HashHref => $"#{this}";

    internal static string[] Segments(string path) => path.Split('/', StringSplitOptions.RemoveEmptyEntries);
}

/// <summary>The page on screen and its params, as Route in the Electron Shell.</summary>
/// <param name="Location">The location routed.</param>
/// <param name="Page">Null when no page matches the location.</param>
/// <param name="Area">The page's area, or the one whose path the location is under, else the first; null without areas.</param>
/// <param name="Params">Path params, then the query.</param>
public sealed record MaRoute(
    MaRouteLocation Location,
    MaPageContribution? Page,
    MaAreaContribution? Area,
    IReadOnlyDictionary<string, string> Params);

/// <summary>
/// Moves the shell between pages, as navigateTo and useNavigate in the Electron Shell: the location is the fragment of
/// the address ("#/code/files?x=1"), so the back and forward buttons and a plain <c>&lt;a href="#/..."&gt;</c> link
/// route as a click does. MaShell makes one, gives it to every page and shows it as its Navigator; a component under
/// MaShell receives it as a cascading MaNavigator.
/// </summary>
public sealed class MaNavigator : IAsyncDisposable
{
    private readonly NavigationManager navigation;
    private readonly MaAppDefinition app;
    private readonly Dictionary<string, MaRouteLocation> visited = new();
    private readonly MaJsModule? module;
    private DotNetObjectReference<MaNavigator>? self;
    private IJSObjectReference? listener;

    /// <summary>Follows the address's fragment for the pages and areas of <paramref name="app"/>.</summary>
    /// <param name="navigation">The address.</param>
    /// <param name="app">The app's pages and areas.</param>
    /// <param name="js">Lets <see cref="ListenAsync"/> follow plain "#/..." links; without it only Navigate, NavigateTo and the back and forward buttons route.</param>
    public MaNavigator(NavigationManager navigation, MaAppDefinition app, IJSRuntime? js = null)
    {
        this.navigation = navigation;
        this.app = app;
        if (js is not null) module = new MaJsModule(js, "navigation");
        Route = app.Resolve(LocationOf(navigation.Uri));
        Remember();
        navigation.LocationChanged += OnLocationChanged;
    }

    /// <summary>The current route.</summary>
    public MaRoute Route { get; private set; }

    /// <summary>Raised after the route changes.</summary>
    public event Action<MaRoute>? RouteChanged;

    /// <summary>Moves to a location ("/projects/42?tab=log" or a MaRouteLocation).</summary>
    /// <param name="target">The location.</param>
    /// <param name="replace">Replace the current history entry instead of adding one.</param>
    public void NavigateTo(string target, bool replace = false) => NavigateTo(MaRouteLocation.Parse(target), replace);

    /// <inheritdoc cref="NavigateTo(string, bool)"/>
    public void NavigateTo(MaRouteLocation target, bool replace = false)
    {
        if (target.ToString() == Route.Location.ToString()) return;
        navigation.NavigateTo($"{navigation.Uri.Split('#')[0]}{target.HashHref}", new NavigationOptions { ReplaceHistoryEntry = replace });
        Apply(target);
    }

    /// <summary>Moves to a page by id with params (<c>:name</c> path params, the rest as query). Throws for an unknown page id.</summary>
    public void Navigate(string pageId, IReadOnlyDictionary<string, string>? parameters = null, bool replace = false)
    {
        var page = app.Pages.FirstOrDefault(candidate => candidate.Id == pageId)
            ?? throw new ArgumentException($"Navigate: no page has the id \"{pageId}\".", nameof(pageId));
        NavigateTo(MaAppDefinition.PageLocation(page, parameters), replace);
    }

    /// <summary>Where switching to the area goes: the last location shown in it, else the area's path.</summary>
    public MaRouteLocation AreaLocation(MaAreaContribution area) =>
        visited.GetValueOrDefault(area.Id) ?? new MaRouteLocation(MaAppDefinition.AreaPath(area), new Dictionary<string, string>());

    /// <summary>Switches to the area, where it last was.</summary>
    public void OpenArea(string areaId)
    {
        if (app.Areas.FirstOrDefault(area => area.Id == areaId) is { } area) NavigateTo(AreaLocation(area));
    }

    /// <summary>
    /// Starts following the address's fragment in the page, so a plain <c>&lt;a href="#/..."&gt;</c> link routes:
    /// Blazor records a same-page fragment change without raising LocationChanged. Call once JS can run (after the
    /// first render); a later call, or one without a JS runtime, does nothing. A link's href resolves against the
    /// page's &lt;base href&gt;, so on a page other than the base one it names the page too ("shell#/code").
    /// </summary>
    public async Task ListenAsync()
    {
        if (module is null || self is not null) return;
        self = DotNetObjectReference.Create(this);
        listener = await module.InvokeAsync<IJSObjectReference>("listenFragment", self, nameof(OnHashChange));
    }

    /// <summary>Called by the navigation module when the address's fragment changes.</summary>
    [JSInvokable]
    public void OnHashChange(string uri) => Apply(LocationOf(uri));

    /// <inheritdoc/>
    public async ValueTask DisposeAsync()
    {
        navigation.LocationChanged -= OnLocationChanged;
        try
        {
            if (listener is not null)
            {
                await listener.InvokeVoidAsync("dispose");
                await listener.DisposeAsync();
            }
        }
        catch (JSDisconnectedException)
        {
            // The page is gone, and its listener with it.
        }
        self?.Dispose();
        if (module is not null) await module.DisposeAsync();
    }

    private static MaRouteLocation LocationOf(string uri)
    {
        var at = uri.IndexOf('#');
        return MaRouteLocation.Parse(at < 0 ? "" : uri[(at + 1)..]);
    }

    private void Remember()
    {
        if (Route.Area is { } area) visited[area.Id] = Route.Location;
    }

    private void OnLocationChanged(object? sender, LocationChangedEventArgs e) => Apply(LocationOf(e.Location));

    // Blazor records a same-page fragment change in the history without raising LocationChanged, so NavigateTo
    // applies its own and a plain link arrives through OnHashChange; the back and forward buttons arrive through
    // LocationChanged. The same location arriving twice routes once.
    private void Apply(MaRouteLocation location)
    {
        if (location.ToString() == Route.Location.ToString()) return;
        Route = app.Resolve(location);
        Remember();
        RouteChanged?.Invoke(Route);
    }
}
