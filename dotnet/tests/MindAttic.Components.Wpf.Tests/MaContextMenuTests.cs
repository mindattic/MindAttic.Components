using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T59: MaContextMenu themes itself and plain items without any explicit style.</summary>
public sealed class MaContextMenuTests
{
    [Test]
    public void Plain_items_nested_items_and_separators_take_the_dropdown_look() => Sta(() =>
    {
        var rename = new MenuItem { Header = "Rename", Icon = "\uE70F" };
        var limit = new MenuItem { Header = "80%" };
        var limits = new MenuItem { Header = "Org limit", Items = { limit } };
        var rule = new Separator();
        var menu = new MaContextMenu { Items = { rename, rule, limits } };
        Open(menu, window =>
        {
            Assert.That(menu.Background, Is.EqualTo(window.FindResource("MaChrome")));
            Assert.That(menu.BorderBrush, Is.EqualTo(window.FindResource("MaChromeBorder")));
            Assert.That(rename.Foreground, Is.EqualTo(window.FindResource("MaText")));
            Assert.That(rule.Background, Is.EqualTo(window.FindResource("MaMuted")));
            Assert.That(Part(rename, "Icon").Visibility, Is.EqualTo(Visibility.Visible));
            Assert.That(Part(limits, "Icon").Visibility, Is.EqualTo(Visibility.Collapsed));
            Assert.That(Part(limits, "Chevron").Visibility, Is.EqualTo(Visibility.Visible));

            limits.IsSubmenuOpen = true;
            Pump();
            Assert.That(limit.IsVisible, Is.True);
            Assert.That(Part(limit, "Chevron").Visibility, Is.EqualTo(Visibility.Collapsed), "a nested item has the themed template");
        });
    });

    [Test]
    public void Items_made_from_a_bound_list_are_themed_too() => Sta(() =>
    {
        var menu = new MaContextMenu { ItemsSource = new[] { "Rename", "Org limit" } };
        Open(menu, window =>
        {
            var item = (MenuItem)menu.ItemContainerGenerator.ContainerFromIndex(1);
            Assert.That(item.Foreground, Is.EqualTo(window.FindResource("MaText")));
            Assert.That(Part(item, "Bg"), Is.InstanceOf<Border>());
        });
    });

    private static FrameworkElement Part(MenuItem item, string name) => (FrameworkElement)item.Template.FindName(name, item);

    private static void Open(ContextMenu menu, Action<Window> check)
    {
        var target = new Border { ContextMenu = menu };
        var window = OffScreenWindow.Create(400, 300, new Grid { Children = { target } });
        try
        {
            OffScreenWindow.Show(window);
            Pump();
            menu.PlacementTarget = target;
            menu.IsOpen = true;
            Pump();
            check(window);
        }
        finally
        {
            menu.IsOpen = false;
            window.Close();
        }
    }

    private static void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.SystemIdle, () => { });

    private static void Sta(Action test)
    {
        ExceptionDispatchInfo? failure = null;
        var thread = new Thread(() =>
        {
            try { test(); }
            catch (Exception ex) { failure = ExceptionDispatchInfo.Capture(ex); }
            finally { Dispatcher.CurrentDispatcher.InvokeShutdown(); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        failure?.Throw();
    }
}
