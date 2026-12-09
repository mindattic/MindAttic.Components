using MindAttic.Components.Maui.WebShell;

namespace MindAttic.Components.Maui.WebShell.Sample;

public static class MauiProgram
{
    public static MauiApp CreateMauiApp()
    {
        var builder = MauiApp.CreateBuilder();
        builder.UseMauiApp<App>();
        builder.UseMindAtticWebShell();
        return builder.Build();
    }
}
