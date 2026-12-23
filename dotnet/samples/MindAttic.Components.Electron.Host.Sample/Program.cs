using Echo.Contract;
using Echo.UiHost;
using MindAttic.Components.Electron.Host;

var builder = WebApplication.CreateBuilder(args);
builder.AddElectronHost(options =>
{
    options.AppName = builder.Configuration["AppName"] ?? "Echo.Sample";
    options.HostName = "Echo.UiHost";
    options.UseMindAtticLog = false;
    options.SingleInstance = builder.Configuration.GetValue("SingleInstance", false);
});
builder.AddContract<IEchoMethods, EchoMethods>();

var app = builder.Build();
app.MapElectronHost();
app.Services.GetRequiredService<IElectronState>().Set(EchoStatePaths.History, new EchoHistoryState(0, []));
app.Run();
