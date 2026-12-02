using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T110: MaTreeNode.GroupByDelimiter (plain model logic) and the MaTree / MaTreeItem control it feeds
/// -- the tree the Orchestrator's "Open Project" repo picker groups ~90 repo names with by their dot-prefixes
/// (M.ORCH-T2107). MaTree has no popup of its own, so every test shows it directly.</summary>
public sealed class MaTreeTests
{
    // ---- MaTreeNode.GroupByDelimiter: no UI involved ----

    [Test]
    public void Dots_group_into_a_multi_level_prefix_tree_with_a_no_dot_leaf_at_the_top()
    {
        var roots = MaTreeNode.GroupByDelimiter(["Unity.GridGame", "Unity.Eve", "Unity.Shared", "Mods.GTFO.EZ.AbsurdItems", "Gadfly"]);

        Assert.That(roots.Select(n => n.Name), Is.EqualTo(["Mods", "Unity", "Gadfly"]));

        var mods = roots[0];
        Assert.That(mods.IsLeaf, Is.False);
        Assert.That(mods.Key, Is.EqualTo("Mods"));
        var gtfo = mods.Children.Single();
        Assert.That(gtfo.IsLeaf, Is.False);
        Assert.That(gtfo.Key, Is.EqualTo("Mods.GTFO"));
        var ez = gtfo.Children.Single();
        Assert.That(ez.IsLeaf, Is.False);
        Assert.That(ez.Key, Is.EqualTo("Mods.GTFO.EZ"));
        var absurdItems = ez.Children.Single();
        Assert.That(absurdItems.IsLeaf, Is.True);
        Assert.That(absurdItems.Key, Is.EqualTo("Mods.GTFO.EZ.AbsurdItems"));
        Assert.That(absurdItems.Children, Is.Empty);

        var unity = roots[1];
        Assert.That(unity.Children.Select(n => n.Name), Is.EqualTo(["Eve", "GridGame", "Shared"]));
        foreach (var n in unity.Children) Assert.That(n.IsLeaf, Is.True);

        var gadfly = roots[2];
        Assert.That(gadfly.IsLeaf, Is.True);
        Assert.That(gadfly.Key, Is.EqualTo("Gadfly"));
        Assert.That(gadfly.Children, Is.Empty);
    }

    [Test]
    public void A_divider_is_neither_a_leaf_nor_checked_and_leaves_start_unchecked()
    {
        var divider = MaTreeNode.Divider();
        Assert.That(divider.IsDivider, Is.True);
        Assert.That(divider.IsLeaf, Is.False);
        Assert.That(divider.IsChecked, Is.False);
        Assert.That(divider.Children, Is.Empty);
        foreach (var n in MaTreeNode.GroupByDelimiter(["A.B", "C"])) Assert.That(n.IsDivider || n.IsChecked, Is.False);
    }

    [Test]
    public void Groups_sort_before_leaves_each_alphabetical_and_collapsed_by_default()
    {
        var roots = MaTreeNode.GroupByDelimiter(["Zebra", "Ant.One", "Beta.Two", "Apple"]);
        Assert.That(roots.Select(n => n.Name), Is.EqualTo(["Ant", "Beta", "Apple", "Zebra"]));
        foreach (var n in roots) Assert.That(n.IsExpanded, Is.False);
    }

    [Test]
    public void A_custom_delimiter_and_a_non_string_item_type_both_work_and_a_leaf_carries_its_source_item()
    {
        var items = new[] { (Name: "a/b", Id: 1), (Name: "a/c", Id: 2), (Name: "solo", Id: 3) };
        var roots = MaTreeNode.GroupByDelimiter(items, i => i.Name, '/');

        var a = roots.Single(n => n.Name == "a");
        Assert.That(a.IsLeaf, Is.False);
        Assert.That(a.Tag, Is.Null);
        Assert.That(a.Children.Count, Is.EqualTo(2));
        var b = a.Children.Single(n => n.Name == "b");
        Assert.That(b.IsLeaf, Is.True);
        Assert.That(b.Tag, Is.EqualTo(items[0]));

        var solo = roots.Single(n => n.Name == "solo");
        Assert.That(solo.IsLeaf, Is.True);
        Assert.That(solo.Tag, Is.EqualTo(items[2]));
    }

    // ---- MaTree / MaTreeItem ----

    private static MaTree Tree(StaHost h, IEnumerable<MaTreeNode> roots) => h.Show(new MaTree { ItemsSource = roots, Width = 260 });

    private static MaTreeItem Container(ItemsControl owner, MaTreeNode node) =>
        (MaTreeItem)owner.ItemContainerGenerator.ContainerFromItem(node);

    private static T Part<T>(Control owner, string name) where T : class => (T)owner.Template.FindName(name, owner);

    [Test]
    public void Root_containers_are_wired_to_their_nodes_children_and_named_for_automation() => StaHost.Run(h =>
    {
        var roots = MaTreeNode.GroupByDelimiter(["Unity.GridGame", "Unity.Eve", "Gadfly"]);
        var tree = Tree(h, roots);
        var unity = roots.Single(n => n.Name == "Unity");
        var gadfly = roots.Single(n => n.Name == "Gadfly");

        var unityItem = Container(tree, unity);
        var gadflyItem = Container(tree, gadfly);

        Assert.That(unityItem.ItemsSource, Is.SameAs(unity.Children));
        Assert.That(AutomationProperties.GetName(unityItem), Is.EqualTo("Unity"));
        Assert.That(AutomationProperties.GetName(gadflyItem), Is.EqualTo("Gadfly"));
        Assert.That(Part<TextBlock>(gadflyItem, MaTreeItem.PartArrow).Visibility, Is.EqualTo(Visibility.Hidden));
        Assert.That(Part<TextBlock>(unityItem, MaTreeItem.PartArrow).Visibility, Is.Not.EqualTo(Visibility.Hidden));
    });

    [Test]
    public void Clicking_a_group_row_toggles_its_node_expanded_instead_of_selecting_it() => StaHost.Run(h =>
    {
        var roots = MaTreeNode.GroupByDelimiter(["Unity.GridGame", "Unity.Eve"]);
        var tree = Tree(h, roots);
        var unity = roots[0];
        var unityItem = Container(tree, unity);

        Assert.That(unity.IsExpanded, Is.False);
        Click(unityItem);
        h.Pump();
        Assert.That(unity.IsExpanded, Is.True);
        Assert.That(unityItem.IsExpanded, Is.True);
        Assert.That(unityItem.IsSelected, Is.False);
        Assert.That(tree.SelectedLeaf, Is.Null);

        Click(unityItem);
        h.Pump();
        Assert.That(unity.IsExpanded, Is.False);
        Assert.That(unityItem.IsExpanded, Is.False);
    });

    [Test]
    public void Expanding_nodes_in_the_model_expands_their_containers_down_to_a_nested_leaf() => StaHost.Run(h =>
    {
        var roots = MaTreeNode.GroupByDelimiter(["Mods.GTFO.EZ.AbsurdItems"]);
        roots[0].IsExpanded = true; // Mods
        roots[0].Children[0].IsExpanded = true; // GTFO
        roots[0].Children[0].Children[0].IsExpanded = true; // EZ
        var tree = Tree(h, roots);
        h.Pump();

        var mods = Container(tree, roots[0]);
        Assert.That(mods.IsExpanded, Is.True);
        var gtfo = Container(mods, roots[0].Children[0]);
        Assert.That(gtfo, Is.Not.Null);
        Assert.That(gtfo.IsExpanded, Is.True);
        var ez = Container(gtfo, roots[0].Children[0].Children[0]);
        Assert.That(ez, Is.Not.Null);
        Assert.That(ez.IsExpanded, Is.True);
        var leaf = Container(ez, roots[0].Children[0].Children[0].Children[0]);
        Assert.That(leaf, Is.Not.Null);
        Assert.That(((MaTreeNode)leaf.DataContext).Key, Is.EqualTo("Mods.GTFO.EZ.AbsurdItems"));
    });

    [Test]
    public void Selecting_a_leaf_sets_SelectedLeaf_and_raises_LeafSelected_once() => StaHost.Run(h =>
    {
        var roots = MaTreeNode.GroupByDelimiter(["Unity.GridGame", "Unity.Eve"]);
        roots[0].IsExpanded = true;
        var tree = Tree(h, roots);
        h.Pump();
        var unityItem = Container(tree, roots[0]);
        var eve = roots[0].Children.Single(n => n.Name == "Eve");
        var eveItem = Container(unityItem, eve);

        var raisedCount = 0;
        MaTreeNode? raisedOld = null, raisedNew = null;
        tree.LeafSelected += (_, e) =>
        {
            raisedCount++;
            raisedOld = e.OldValue;
            raisedNew = e.NewValue;
        };

        eveItem.IsSelected = true;
        h.Pump();

        Assert.That(raisedCount, Is.EqualTo(1));
        Assert.That(raisedOld, Is.Null);
        Assert.That(raisedNew, Is.SameAs(eve));
        Assert.That(tree.SelectedLeaf, Is.SameAs(eve));
        Assert.That(Part<Border>(eveItem, MaTreeItem.PartSelectedBar).Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(eveItem.FontWeight, Is.EqualTo(FontWeights.SemiBold));
    });

    [Test]
    public void A_groups_container_never_becomes_selected() => StaHost.Run(h =>
    {
        var roots = MaTreeNode.GroupByDelimiter(["Unity.GridGame"]);
        var tree = Tree(h, roots);
        var unityItem = Container(tree, roots[0]);

        Click(unityItem);
        h.Pump();
        Assert.That(unityItem.IsSelected, Is.False);
        Assert.That(tree.SelectedLeaf, Is.Null);
    });

    [Test]
    public void The_tree_is_themed_transparent_with_MaText_rows() => StaHost.Run(h =>
    {
        var roots = MaTreeNode.GroupByDelimiter(["Gadfly"]);
        var tree = Tree(h, roots);
        Assert.That(tree.Background, Is.EqualTo(Brushes.Transparent));
        Assert.That(tree.Foreground, Is.SameAs(h.Window.FindResource("MaText")));

        var gadflyItem = Container(tree, roots[0]);
        Assert.That(gadflyItem.Foreground, Is.SameAs(h.Window.FindResource("MaText")));
    });

    // ---- harness ----

    private static void Click(UIElement element) =>
        element.RaiseEvent(new MouseButtonEventArgs(Mouse.PrimaryDevice, 0, MouseButton.Left)
        {
            RoutedEvent = UIElement.MouseLeftButtonDownEvent,
            Source = element,
        });
}
