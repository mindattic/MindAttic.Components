namespace MindAttic.Components.Maui.Gallery;

public partial class App : Application
{
    public App()
    {
        InitializeComponent();
    }

    protected override Window CreateWindow(IActivationState? activationState) =>
        new(new MainPage()) { Title = "MindAttic MAUI Gallery" };
}
