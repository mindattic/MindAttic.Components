using __APP__.Contract;
using __APP__.UiHost;
using MindAttic.Components.Electron.Host;

var builder = WebApplication.CreateBuilder(args);
builder.AddElectronHost();
builder.AddContract<I__CONTRACT__Methods, AppMethods>();

var app = builder.Build();
app.MapElectronHost();
app.Services.GetRequiredService<IElectronState>().Set(
    __CONTRACT__StatePaths.AppStatus,
    new AppStatusState(DateTimeOffset.UtcNow.ToString("O"), 0));
app.Run();
