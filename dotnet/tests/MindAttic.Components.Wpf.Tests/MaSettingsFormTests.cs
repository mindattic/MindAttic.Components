using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T159: MaSettingsForm renders any app's settings manifest as rows and edits the settings JSON in place.</summary>
public sealed class MaSettingsFormTests
{
    private const string P = "MindAttic:Settings:SampleApp";

    // The shape MindAttic.Vault's SettingsManifestBuilder writes for SettingsManifestTests' SampleSettings.
    private const string ManifestJson = """
    {
      "schemaVersion": 1, "appId": "SampleApp", "displayName": "Sample App", "icon": "cog", "settingsFile": "settings.json",
      "configurationPrefix": "MindAttic:Settings:SampleApp",
      "fields": [
        { "name": "MindAttic:Settings:SampleApp:darkTheme", "property": "darkTheme", "label": "Dark theme", "group": "General", "order": 100002, "kind": "Bool", "readOnly": false, "nullable": false, "default": true },
        { "name": "MindAttic:Settings:SampleApp:maxLossPerTrade", "property": "maxLossPerTrade", "label": "Max loss per trade", "group": "Risk", "help": "Dollars", "order": 1, "kind": "Decimal", "readOnly": false, "nullable": false, "default": 50, "min": 0, "max": 10000 },
        { "name": "MindAttic:Settings:SampleApp:mode", "property": "mode", "label": "Mode", "group": "Risk", "order": 2, "kind": "Choice", "readOnly": false, "nullable": false, "default": 0,
          "choices": [ { "value": 0, "label": "Paper" }, { "value": 1, "label": "Live" } ] },
        { "name": "MindAttic:Settings:SampleApp:retryCount", "property": "retryCount", "label": "Retry count", "group": "General", "order": 100003, "kind": "Integer", "readOnly": false, "nullable": false, "default": 3, "min": 0, "max": 10 },
        { "name": "MindAttic:Settings:SampleApp:dataFolder", "property": "dataFolder", "label": "Data folder", "group": "General", "order": 100004, "kind": "Path", "readOnly": false, "nullable": true, "default": "C:\\Data", "pathKind": "Folder" },
        { "name": "MindAttic:Settings:SampleApp:exe", "property": "exe", "label": "Exe", "group": "General", "order": 100005, "kind": "Path", "readOnly": false, "nullable": true, "default": "", "pathKind": 0, "pathFilter": "Executables|*.exe" },
        { "name": "MindAttic:Settings:SampleApp:endpoint", "property": "endpoint", "label": "Endpoint", "group": "General", "order": 100006, "kind": "Url", "readOnly": false, "nullable": true, "default": "https://example.com" },
        { "name": "MindAttic:Settings:SampleApp:notes", "property": "notes", "label": "Notes", "group": "General", "order": 100007, "kind": "Multiline", "readOnly": false, "nullable": true, "default": "first line" },
        { "name": "MindAttic:Settings:SampleApp:size", "property": "size", "label": "Size", "group": "General", "order": 100008, "kind": "Choice", "readOnly": false, "nullable": true, "default": "small",
          "choices": [ { "value": "small", "label": "small" }, { "value": "large", "label": "large" } ] },
        { "name": "MindAttic:Settings:SampleApp:pollInterval", "property": "pollInterval", "label": "Poll interval", "group": "General", "order": 100009, "kind": "TimeSpan", "readOnly": false, "nullable": false, "default": "00:00:30" },
        { "name": "MindAttic:Settings:SampleApp:startAt", "property": "startAt", "label": "Start at", "group": "General", "order": 100010, "kind": "DateTime", "readOnly": false, "nullable": false, "default": "2026-01-01T00:00:00" },
        { "name": "MindAttic:Settings:SampleApp:symbols", "property": "symbols", "label": "Symbols", "group": "General", "order": 100011, "kind": "StringList", "readOnly": false, "nullable": true, "default": [ "SPY" ] },
        { "name": "MindAttic:Settings:SampleApp:aliases", "property": "aliases", "label": "Aliases", "group": "General", "order": 100012, "kind": "Dictionary", "readOnly": false, "nullable": true, "default": { "es": "ES=F" } },
        { "name": "MindAttic:Settings:SampleApp:server", "property": "server", "label": "Server", "group": "General", "order": 100013, "kind": "Object", "readOnly": false, "nullable": true, "default": { "port": 8080 },
          "fields": [ { "name": "MindAttic:Settings:SampleApp:server:port", "property": "port", "label": "Port", "group": "General", "order": 100000, "kind": "Integer", "readOnly": false, "nullable": false, "default": 8080, "min": 1, "max": 65535 } ] },
        { "name": "MindAttic:Settings:SampleApp:profiles", "property": "profiles", "label": "Profiles", "group": "General", "order": 100014, "kind": "Collection", "readOnly": false, "nullable": true, "default": [],
          "itemLabel": "name", "itemName": "profile", "itemDefault": { "name": "New profile", "enabled": true },
          "fields": [
            { "name": "MindAttic:Settings:SampleApp:profiles:*:name", "property": "name", "label": "Profile name", "group": "General", "order": 100000, "kind": "Text", "readOnly": false, "nullable": true, "default": "New profile" },
            { "name": "MindAttic:Settings:SampleApp:profiles:*:enabled", "property": "enabled", "label": "Enabled", "group": "General", "order": 100001, "kind": "Bool", "readOnly": false, "nullable": false, "default": true } ] },
        { "name": "MindAttic:Settings:SampleApp:connectionString", "property": "connectionString", "label": "Local db", "group": "General", "order": 100015, "kind": "Text", "readOnly": false, "nullable": true, "default": "Data Source=app.db" },
        { "name": "MindAttic:Settings:SampleApp:blob", "property": "blob", "label": "Blob", "group": "General", "order": 100016, "kind": "Unknown", "readOnly": true, "nullable": true, "default": { "a": 1 } }
      ],
      "credentials": [ { "providerId": "claude", "displayName": "Claude", "required": true, "purpose": "Writes summaries" } ]
    }
    """;

    private sealed class Ctx(StaHost host, MaSettingsForm form, JsonObject doc, List<string> changed)
    {
        public StaHost H { get; } = host;
        public MaSettingsForm Form { get; } = form;
        public JsonObject Doc { get; } = doc;
        public List<string> Changed { get; } = changed;
        public MaSettingRow Row(string property) => Form.FindRow(P + ":" + property) ?? throw new InvalidOperationException("no row " + property);
        public T Editor<T>(string property) where T : FrameworkElement => (T)Row(property).Editor;
        public string Json(string property) => Doc[property]?.ToJsonString() ?? "<missing>";
    }

    private static void Run(Action<Ctx> test, string doc = "{}", string manifest = ManifestJson, Action<MaSettingsForm>? setup = null, double formHeight = double.NaN) =>
        StaHost.Run(h =>
        {
            var form = new MaSettingsForm { Height = formHeight };
            setup?.Invoke(form);
            var document = JsonNode.Parse(doc)!.AsObject();
            form.Load(JsonNode.Parse(manifest)!.AsObject(), document);
            var changed = new List<string>();
            form.FieldChanged += (_, e) => changed.Add(e.FieldName);
            h.Show(form);
            test(new Ctx(h, form, document, changed));
        }, 700, 600);

    // ---- layout ----

    [Test]
    public void One_row_per_field_grouped_under_headings_and_sorted_by_order() => Run(c =>
    {
        var top = ((Panel)((ScrollViewer)c.Form.ScrollViewer).Content).Children.OfType<Panel>().Single().Children;
        var sequence = top.OfType<FrameworkElement>()
            .Select(e => e is TextBlock t ? "#" + AutomationProperties.GetName(t) : ((MaSettingRow)e).Context.Property).ToList();
        Assert.That(sequence, Is.EqualTo(["#Risk", "maxLossPerTrade", "mode", "#General", "darkTheme", "retryCount", "dataFolder", "exe", "endpoint", "notes",
            "size", "pollInterval", "startAt", "symbols", "aliases", "server", "profiles", "connectionString", "blob"]));
        foreach (var r in top.OfType<MaSettingRow>()) Assert.That(r.HorizontalAlignment, Is.EqualTo(HorizontalAlignment.Stretch));
        Assert.That(c.Changed, Is.Empty);
        Assert.That(c.Doc.ToJsonString(), Is.EqualTo("{}"));
    });

    [Test]
    public void A_row_shows_the_label_the_copyable_full_name_and_the_help() => Run(c =>
    {
        var row = c.Row("maxLossPerTrade");
        var texts = StaHost.Descendants<TextBlock>(row).Select(t => t.Text).ToList();
        Assert.That(texts, Does.Contain("Max loss per trade"));
        Assert.That(texts, Does.Contain("Dollars"));
        Assert.That(row.NameBox.Text, Is.EqualTo(P + ":maxLossPerTrade"));
        Assert.That(row.NameBox.IsReadOnly, Is.True);
        row.NameBox.SelectAll();
        Assert.That(row.NameBox.SelectedText, Is.EqualTo(P + ":maxLossPerTrade"));
        Assert.That(AutomationProperties.GetName(row.Editor), Is.EqualTo("Max loss per trade"));
        Assert.That(AutomationProperties.GetHelpText(row.Editor), Is.EqualTo("Dollars"));
    });

    // ---- each kind: default shown when missing, edit writes the right JSON ----

    [Test]
    public void Text_shows_its_default_and_writes_a_string() => Run(c =>
    {
        var box = c.Editor<TextBox>("connectionString");
        Assert.That(box.Text, Is.EqualTo("Data Source=app.db"));
        box.Text = "Data Source=other.db";
        Assert.That(c.Json("connectionString"), Is.EqualTo("\"Data Source=other.db\""));
        Assert.That(c.Changed, Is.EqualTo([P + ":connectionString"]));
    });

    [Test]
    public void A_value_in_the_document_wins_over_the_default() => Run(c =>
    {
        Assert.That(c.Editor<TextBox>("connectionString").Text, Is.EqualTo("mine.db"));
        Assert.That(c.Editor<TextBox>("retryCount").Text, Is.EqualTo("7"));
        Assert.That(c.Editor<CheckBox>("darkTheme").IsChecked, Is.False);
    }, """{ "connectionString": "mine.db", "retryCount": 7, "darkTheme": false }""");

    [Test]
    public void Multiline_is_a_text_area_and_writes_a_string() => Run(c =>
    {
        var box = c.Editor<TextBox>("notes");
        Assert.That(box.Style, Is.SameAs(c.H.Window.FindResource("MaTextArea")));
        Assert.That(box.Text, Is.EqualTo("first line"));
        box.Text = "a\nb";
        Assert.That(c.Doc["notes"]!.GetValue<string>(), Is.EqualTo("a\nb"));
    });

    [Test]
    public void Bool_is_an_MaCheck_and_writes_true_or_false() => Run(c =>
    {
        var check = c.Editor<CheckBox>("darkTheme");
        Assert.That(check.Style, Is.SameAs(c.H.Window.FindResource("MaCheck")));
        Assert.That(check.IsChecked, Is.True);
        check.IsChecked = false;
        Assert.That(c.Json("darkTheme"), Is.EqualTo("false"));
        check.IsChecked = true;
        Assert.That(c.Json("darkTheme"), Is.EqualTo("true"));
        Assert.That(c.Changed.Count, Is.EqualTo(2));
    });

    [Test]
    public void Integer_parses_invariantly_and_writes_a_number() => Run(c =>
    {
        var box = c.Editor<TextBox>("retryCount");
        Assert.That(box.Text, Is.EqualTo("3"));
        box.Text = "5";
        Assert.That(c.Doc["retryCount"]!.GetValueKind(), Is.EqualTo(JsonValueKind.Number));
        Assert.That(c.Json("retryCount"), Is.EqualTo("5"));
    });

    [Test]
    public void Decimal_parses_invariantly_and_writes_a_number() => Run(c =>
    {
        var box = c.Editor<TextBox>("maxLossPerTrade");
        Assert.That(box.Text, Is.EqualTo("50"));
        box.Text = "12.75";
        Assert.That(c.Json("maxLossPerTrade"), Is.EqualTo("12.75"));
        Assert.That(c.Doc["maxLossPerTrade"]!.GetValueKind(), Is.EqualTo(JsonValueKind.Number));
    });

    [Test]
    public void Invalid_numbers_are_not_written_and_show_on_Validate() => Run(c =>
    {
        c.Editor<TextBox>("retryCount").Text = "five";
        c.Editor<TextBox>("maxLossPerTrade").Text = "12,5";
        Assert.That(c.Json("retryCount"), Is.EqualTo("<missing>"));
        Assert.That(c.Json("maxLossPerTrade"), Is.EqualTo("<missing>"));
        Assert.That(c.Changed, Is.Empty);

        var errors = c.Form.Validate();
        Assert.That(errors, Does.Contain(new MaSettingError(P + ":retryCount", "Enter a whole number")));
        Assert.That(errors, Does.Contain(new MaSettingError(P + ":maxLossPerTrade", "Enter a number (use . for decimals)")));
        Assert.That(c.Row("retryCount").Error, Is.EqualTo("Enter a whole number"));
    });

    [Test]
    public void Choice_of_a_numeric_enum_writes_back_the_number() => Run(c =>
    {
        var picker = c.Editor<MaPicker>("mode");
        Assert.That(((MaPickerItem)picker.SelectedItem).Content, Is.EqualTo("Paper"));
        picker.SelectedIndex = 1;
        Assert.That(c.Json("mode"), Is.EqualTo("1"));
        Assert.That(c.Doc["mode"]!.GetValueKind(), Is.EqualTo(JsonValueKind.Number));
        Assert.That(c.Changed, Is.EqualTo([P + ":mode"]));
    });

    [Test]
    public void Choice_selects_the_documents_value_and_writes_a_string_choice() => Run(c =>
    {
        Assert.That(((MaPickerItem)c.Editor<MaPicker>("mode").SelectedItem).Content, Is.EqualTo("Live"));
        var size = c.Editor<MaPicker>("size");
        Assert.That(((MaPickerItem)size.SelectedItem).Content, Is.EqualTo("small"));
        size.SelectedIndex = 1;
        Assert.That(c.Json("size"), Is.EqualTo("\"large\""));
    }, """{ "mode": 1 }""");

    [Test]
    public void Choice_keeps_an_unlisted_value_visible_and_unchanged() => Run(c =>
    {
        var picker = c.Editor<MaPicker>("mode");
        Assert.That(picker.Items.Count, Is.EqualTo(3));
        Assert.That((string)((MaPickerItem)picker.SelectedItem).Content, Does.Contain("7"));
        Assert.That(c.Json("mode"), Is.EqualTo("7"));
    }, """{ "mode": 7 }""");

    [Test]
    public void Url_writes_a_valid_url_and_rejects_anything_else() => Run(c =>
    {
        var box = c.Editor<TextBox>("endpoint");
        Assert.That(box.Text, Is.EqualTo("https://example.com"));
        box.Text = "https://api.example.com/v1";
        Assert.That(c.Json("endpoint"), Is.EqualTo("\"https://api.example.com/v1\""));
        box.Text = "not a url";
        Assert.That(c.Json("endpoint"), Is.EqualTo("\"https://api.example.com/v1\""));
        Assert.That(c.Form.Validate(), Is.EqualTo([new MaSettingError(P + ":endpoint", "Enter a full URL, e.g. https://example.com")]));
    });

    [Test]
    public void TimeSpan_shows_and_writes_the_hh_mm_ss_string_System_Text_Json_uses() => Run(c =>
    {
        var box = c.Editor<TextBox>("pollInterval");
        Assert.That(box.Text, Is.EqualTo("00:00:30"));
        box.Text = "0:5:0";
        Assert.That(c.Json("pollInterval"), Is.EqualTo("\"00:05:00\""));
        box.Text = "1.02:00:00";
        Assert.That(c.Json("pollInterval"), Is.EqualTo("\"1.02:00:00\""));
        Assert.That(JsonSerializer.Deserialize<TimeSpan>(c.Json("pollInterval")), Is.EqualTo(TimeSpan.FromHours(26)));
        box.Text = "30";
        Assert.That(c.Form.Validate(), Has.Exactly(1).Items);
    });

    [Test]
    public void DateTime_shows_and_writes_an_ISO_date() => Run(c =>
    {
        var box = c.Editor<TextBox>("startAt");
        Assert.That(box.Text, Is.EqualTo("2026-01-01T00:00:00"));
        box.Text = "2026-10-31T09:30:00";
        Assert.That(JsonSerializer.Deserialize<DateTime>(c.Json("startAt")), Is.EqualTo(new DateTime(2026, 10, 31, 9, 30, 0)));
        box.Text = "2026-10-31T09:30:00+02:00";
        Assert.That(JsonSerializer.Deserialize<DateTimeOffset>(c.Json("startAt")), Is.EqualTo(new DateTimeOffset(2026, 10, 31, 9, 30, 0, TimeSpan.FromHours(2))));
        box.Text = "someday";
        Assert.That(c.Form.Validate().Single().Message, Is.EqualTo("Enter a date, e.g. 2026-10-31T09:00:00"));
    });

    [Test]
    public void Path_writes_typed_text_and_Browse_asks_the_picker_for_a_folder_or_a_filtered_file() => Run(c =>
    {
        var requests = new List<MaPathRequest>();
        c.Form.PathPicker = r => { requests.Add(r); return r.IsFolder ? @"D:\Data" : null; };

        var folder = c.Editor<Grid>("dataFolder");
        var box = folder.Children.OfType<TextBox>().Single();
        Assert.That(box.Text, Is.EqualTo(@"C:\Data"));
        c.H.Click(folder.Children.OfType<MaButton>().Single());
        Assert.That(requests[0], Is.EqualTo(new MaPathRequest(P + ":dataFolder", true, null, @"C:\Data")));
        Assert.That(c.Doc["dataFolder"]!.GetValue<string>(), Is.EqualTo(@"D:\Data"));

        var exe = c.Editor<Grid>("exe");
        c.H.Click(exe.Children.OfType<MaButton>().Single());
        Assert.That(requests[1], Is.EqualTo(new MaPathRequest(P + ":exe", false, "Executables|*.exe", "")));
        Assert.That(c.Json("exe"), Is.EqualTo("<missing>"));
        exe.Children.OfType<TextBox>().Single().Text = @"C:\tools\x.exe";
        Assert.That(c.Doc["exe"]!.GetValue<string>(), Is.EqualTo(@"C:\tools\x.exe"));
    });

    [Test]
    public void StringList_adds_edits_and_removes_items() => Run(c =>
    {
        var list = c.Row("symbols").Editor;
        TextBox[] Boxes() => StaHost.Descendants<TextBox>(list).ToArray();
        Assert.That(Boxes().Select(b => b.Text), Is.EqualTo(["SPY"]));

        c.H.Click(StaHost.Descendants<MaButton>(list).Single(b => (string)b.Content == "Add item"));
        Boxes()[1].Text = "QQQ";
        Assert.That(c.Json("symbols"), Is.EqualTo("""["SPY","QQQ"]"""));

        Boxes()[0].Text = "IWM";
        Assert.That(c.Json("symbols"), Is.EqualTo("""["IWM","QQQ"]"""));

        c.H.Click(StaHost.Descendants<MaButton>(list).First(b => AutomationProperties.GetName(b) == "Remove"));
        Assert.That(c.Json("symbols"), Is.EqualTo("""["QQQ"]"""));
        foreach (var n in c.Changed) Assert.That(n, Is.EqualTo(P + ":symbols"));
    });

    [Test]
    public void Dictionary_adds_edits_and_removes_pairs_and_flags_duplicate_or_empty_keys() => Run(c =>
    {
        var editor = c.Row("aliases").Editor;
        TextBox[] Boxes() => StaHost.Descendants<TextBox>(editor).ToArray();
        Assert.That(Boxes().Select(b => b.Text), Is.EqualTo(["es", "ES=F"]));

        c.H.Click(StaHost.Descendants<MaButton>(editor).Single(b => (string)b.Content == "Add entry"));
        Assert.That(c.Form.Validate().Single().Message, Is.EqualTo("Every entry needs a key"));
        Boxes()[2].Text = "nq";
        Boxes()[3].Text = "NQ=F";
        Assert.That(c.Json("aliases"), Is.EqualTo("""{"es":"ES=F","nq":"NQ=F"}"""));
        Assert.That(c.Row("aliases").Error, Is.Null);

        Boxes()[2].Text = "es";
        Assert.That(c.Form.Validate().Single().Message, Is.EqualTo("Duplicate key: es"));
        Boxes()[2].Text = "ym";
        Assert.That(c.Row("aliases").Error, Is.Null);
        Assert.That(c.Json("aliases"), Is.EqualTo("""{"es":"ES=F","ym":"NQ=F"}"""));

        c.H.Click(StaHost.Descendants<MaButton>(editor).First(b => AutomationProperties.GetName(b) == "Remove"));
        Assert.That(c.Json("aliases"), Is.EqualTo("""{"ym":"NQ=F"}"""));
    });

    [Test]
    public void Object_renders_nested_rows_and_creates_the_object_from_its_default_on_first_edit() => Run(c =>
    {
        var port = c.Form.FindRow(P + ":server:port")!;
        var box = (TextBox)port.Editor;
        Assert.That(box.Text, Is.EqualTo("8080"));
        Assert.That(c.Json("server"), Is.EqualTo("<missing>"));

        box.Text = "9090";
        Assert.That(c.Json("server"), Is.EqualTo("""{"port":9090}"""));
        Assert.That(c.Changed, Is.EqualTo([P + ":server:port"]));

        box.Text = "70000";
        Assert.That(c.Form.Validate().Single().Message, Is.EqualTo("Must be between 1 and 65535"));
    });

    [Test]
    public void Object_edits_an_existing_nested_object_in_place() => Run(c =>
    {
        var server = c.Doc["server"];
        ((TextBox)c.Form.FindRow(P + ":server:port")!.Editor).Text = "81";
        Assert.That(c.Doc["server"], Is.SameAs(server));
        Assert.That(c.Json("server"), Is.EqualTo("""{"port":81,"host":"x"}"""));
    }, """{ "server": { "port": 80, "host": "x" } }""");

    [Test]
    public void Collection_lists_items_titled_by_their_label_and_edits_an_items_fields() => Run(c =>
    {
        var editor = c.Row("profiles").Editor;
        var titles = StaHost.Descendants<TextBlock>(editor).Where(t => t.FontWeight == FontWeights.SemiBold).Select(t => t.Text).ToList();
        Assert.That(titles, Is.EqualTo(["Alpha", "Profile 2"]));
        Assert.That(c.Form.FindRow(P + ":profiles:0:name"), Is.Null);

        c.H.Click(StaHost.Descendants<MaButton>(editor).First(b => AutomationProperties.GetName(b) == "Edit Alpha"));
        var name = c.Form.FindRow(P + ":profiles:0:name")!;
        Assert.That(((TextBox)name.Editor).Text, Is.EqualTo("Alpha"));
        ((TextBox)name.Editor).Text = "Beta";
        Assert.That(c.Doc["profiles"]![0]!["name"]!.GetValue<string>(), Is.EqualTo("Beta"));
        Assert.That(c.Changed, Is.EqualTo([P + ":profiles:0:name"]));
        Assert.That(StaHost.Descendants<TextBlock>(editor).Any(t => t.Text == "Beta"), Is.True);

        c.H.Click(StaHost.Descendants<MaButton>(editor).First(b => AutomationProperties.GetName(b) == "Edit Profile 2"));
        var enabled = c.Form.FindRow(P + ":profiles:1:enabled")!;
        Assert.That(((CheckBox)enabled.Editor).IsChecked, Is.True); // missing in the item: the field default
        ((CheckBox)enabled.Editor).IsChecked = false;
        Assert.That(c.Json("profiles"), Is.EqualTo("""[{"name":"Beta","enabled":true},{"enabled":false}]"""));
    }, """{ "profiles": [ { "name": "Alpha", "enabled": true }, {} ] }""");

    [Test]
    public void Collection_add_appends_a_copy_of_itemDefault_and_opens_it() => Run(c =>
    {
        var editor = c.Row("profiles").Editor;
        c.H.Click(StaHost.Descendants<MaButton>(editor).Single(b => (string)b.Content == "Add profile"));
        Assert.That(c.Json("profiles"), Is.EqualTo("""[{"name":"New profile","enabled":true}]"""));
        Assert.That(c.Changed, Is.EqualTo([P + ":profiles"]));
        var name = c.Form.FindRow(P + ":profiles:0:name")!;
        Assert.That(name.IsVisible, Is.True);

        ((TextBox)name.Editor).Text = "Swing";
        c.H.Click(StaHost.Descendants<MaButton>(editor).Single(b => (string)b.Content == "Add profile"));
        Assert.That(c.Json("profiles"), Is.EqualTo("""[{"name":"Swing","enabled":true},{"name":"New profile","enabled":true}]"""));
    });

    [Test]
    public void Collection_remove_drops_the_item_and_renumbers_the_rest() => Run(c =>
    {
        var editor = c.Row("profiles").Editor;
        c.H.Click(StaHost.Descendants<MaButton>(editor).Single(b => AutomationProperties.GetName(b) == "Remove A"));
        Assert.That(c.Json("profiles"), Is.EqualTo("""[{"name":"B"},{"name":"C"}]"""));
        Assert.That(c.Changed, Is.EqualTo([P + ":profiles"]));

        c.H.Click(StaHost.Descendants<MaButton>(editor).Single(b => AutomationProperties.GetName(b) == "Edit C"));
        ((TextBox)c.Form.FindRow(P + ":profiles:1:name")!.Editor).Text = "C2";
        Assert.That(c.Json("profiles"), Is.EqualTo("""[{"name":"B"},{"name":"C2"}]"""));
    }, """{ "profiles": [ { "name": "A" }, { "name": "B" }, { "name": "C" } ] }""");

    [Test]
    public void Unknown_kinds_render_read_only_and_never_write() => Run(c =>
    {
        var box = c.Editor<TextBox>("blob");
        Assert.That(box.IsReadOnly, Is.True);
        Assert.That(box.Text, Is.EqualTo("""{"a":1}"""));
        box.Text = "changed";
        Assert.That(c.Json("blob"), Is.EqualTo("<missing>"));
        Assert.That(c.Changed, Is.Empty);
    });

    [Test]
    public void A_malformed_manifest_never_crashes() => Run(c =>
    {
        Assert.That(c.Editor<TextBox>("future").IsReadOnly, Is.True);
        Assert.That(c.Editor<TextBox>("future").Text, Is.EqualTo("""[1,2]"""));
        Assert.That(c.Editor<TextBox>("noKind").IsReadOnly, Is.True);
        Assert.That(c.Editor<FrameworkElement>("numericKind"), Is.TypeOf<CheckBox>());
        Assert.That(c.Editor<TextBox>("emptyObject").IsReadOnly, Is.True);
        Assert.That(c.Form.Rows.Count(), Is.EqualTo(4));
    }, """{ "future": [1,2] }""", """
    { "configurationPrefix": "MindAttic:Settings:SampleApp",
      "fields": [ 42, "x", null,
        { "name": "MindAttic:Settings:SampleApp:future", "property": "future", "label": "Future", "kind": "Matrix" },
        { "name": "MindAttic:Settings:SampleApp:noKind", "property": "noKind" },
        { "name": "MindAttic:Settings:SampleApp:numericKind", "property": "numericKind", "kind": 2, "order": "first", "min": "low" },
        { "name": "MindAttic:Settings:SampleApp:emptyObject", "property": "emptyObject", "kind": "Object", "fields": "none" } ] }
    """);

    [Test]
    public void An_editor_that_throws_falls_back_to_read_only() => Run(c =>
    {
        Assert.That(c.Editor<TextBox>("connectionString").IsReadOnly, Is.True);
    }, setup: f => f.Editors.Register(MaFieldKinds.Text, _ => throw new InvalidOperationException("broken editor")));

    [Test]
    public void ReadOnly_fields_cannot_be_edited() => Run(c =>
    {
        Assert.That(c.Editor<TextBox>("connectionString").IsReadOnly, Is.True);
        Assert.That(c.Editor<CheckBox>("darkTheme").IsEnabled, Is.False);
    }, manifest: ManifestJson.Replace("\"label\": \"Local db\", \"group\": \"General\", \"order\": 100015, \"kind\": \"Text\", \"readOnly\": false",
        "\"label\": \"Local db\", \"group\": \"General\", \"order\": 100015, \"kind\": \"Text\", \"readOnly\": true")
        .Replace("\"kind\": \"Bool\", \"readOnly\": false, \"nullable\": false, \"default\": true }", "\"kind\": \"Bool\", \"readOnly\": true, \"nullable\": false, \"default\": true }"));

    [Test]
    public void A_host_registers_an_editor_for_a_kind_of_its_own() => Run(c =>
    {
        var row = c.Form.FindRow(P + ":keys:claude")!;
        var button = (Button)row.Editor;
        c.H.Click(button);
        Assert.That(c.Doc["keys"]!.ToJsonString(), Is.EqualTo("""["key1","2026-10-31 IdiotProof"]"""));
        Assert.That(c.Changed, Is.EqualTo([P + ":keys:claude"]));
    }, manifest: """
    { "configurationPrefix": "MindAttic:Settings:SampleApp",
      "fields": [ { "name": "MindAttic:Settings:SampleApp:keys:claude", "property": "keys", "label": "Claude keys", "kind": "CredentialAssignment" } ] }
    """, setup: f => f.Editors.Register("CredentialAssignment", ctx =>
    {
        var button = new Button { Content = "Assign" };
        button.Click += (_, _) => ctx.Write(new JsonArray("key1", "2026-10-31 IdiotProof"));
        return button;
    }));

    // ---- validation ----

    [Test]
    public void Validate_reports_range_required_and_parse_errors_and_fixing_a_value_clears_its_row() => Run(c =>
    {
        var retry = c.Editor<TextBox>("retryCount");
        var loss = c.Editor<TextBox>("maxLossPerTrade");
        retry.Text = "11";
        loss.Text = "";
        c.Editor<TextBox>("pollInterval").Text = "soon";

        var errors = c.Form.Validate();
        Assert.That(errors.Count, Is.EqualTo(3));
        Assert.That(errors, Does.Contain(new MaSettingError(P + ":retryCount", "Must be between 0 and 10")));
        Assert.That(errors, Does.Contain(new MaSettingError(P + ":maxLossPerTrade", "Required: enter a number")));
        Assert.That(c.Row("retryCount").Error, Is.EqualTo("Must be between 0 and 10"));
        Assert.That(c.Json("retryCount"), Is.EqualTo("<missing>"));

        retry.Text = "10";
        Assert.That(c.Row("retryCount").Error, Is.Null);
        Assert.That(c.Json("retryCount"), Is.EqualTo("10"));
        Assert.That(c.Row("maxLossPerTrade").Error, Is.Not.Null);

        c.Form.ClearErrors();
        foreach (var r in c.Form.Rows) Assert.That(r.Error, Is.Null);
        Assert.That(c.Form.Validate(show: false).Count, Is.EqualTo(2));
        foreach (var r in c.Form.Rows) Assert.That(r.Error, Is.Null);
    });

    [Test]
    public void A_clean_form_validates_with_no_errors() => Run(c => Assert.That(c.Form.Validate(), Is.Empty));

    // ---- deep links ----

    [Test]
    public void ScrollTo_brings_the_row_into_view_and_highlights_it_briefly() => Run(c =>
    {
        c.Form.HighlightDuration = TimeSpan.FromMilliseconds(150);
        Assert.That(c.Form.ScrollViewer.VerticalOffset, Is.EqualTo(0));
        Assert.That(c.Form.ScrollTo(P + ":connectionString"), Is.True);
        c.H.Pump();
        var row = c.Row("connectionString");
        Assert.That(c.Form.ScrollViewer.VerticalOffset > 0, Is.True);
        var top = row.TranslatePoint(new Point(0, 0), c.Form.ScrollViewer).Y;
        Assert.That(top, Is.InRange(-1, c.Form.ScrollViewer.ViewportHeight));
        Assert.That(row.IsHighlighted, Is.True);
        Assert.That(row.Background, Is.SameAs(c.H.Window.FindResource("MaHover")));

        Assert.That(c.H.PumpUntil(() => !row.IsHighlighted), Is.True);
        Assert.That(c.Form.ScrollTo(P + ":nope"), Is.False);
        Assert.That(c.Form.ScrollTo(""), Is.False);
    }, formHeight: 240);

    [Test]
    public void ScrollTo_is_case_insensitive_and_opens_the_collection_item_a_field_is_in() => Run(c =>
    {
        Assert.That(c.Form.FindRow(P + ":profiles:1:enabled"), Is.Null);
        Assert.That(c.Form.ScrollTo((P + ":profiles:1:enabled").ToUpperInvariant()), Is.True);
        c.H.Pump();
        var row = c.Form.FindRow(P + ":profiles:1:enabled")!;
        Assert.That(row.IsVisible, Is.True);
        Assert.That(row.IsHighlighted, Is.True);
        Assert.That(c.Form.FindRow(P + ":profiles:0:enabled"), Is.Null);
    }, """{ "profiles": [ { "name": "A" }, { "name": "B" } ] }""", formHeight: 240);

    [Test]
    public void ScrollTo_an_item_name_with_a_star_or_a_missing_index_goes_to_the_collection_row() => Run(c =>
    {
        Assert.That(c.Form.ScrollTo(P + ":profiles:*:name"), Is.True);
        Assert.That(c.Row("profiles").IsHighlighted, Is.True);
        Assert.That(c.Form.ScrollTo(P + ":profiles:9:name"), Is.True);
    }, """{ "profiles": [ { "name": "A" } ] }""", formHeight: 240);

    [Test]
    public void ScrollTo_reopens_a_closed_item_whose_rows_were_built() => Run(c =>
    {
        var editor = c.Row("profiles").Editor;
        var edit = StaHost.Descendants<MaButton>(editor).Single(b => AutomationProperties.GetName(b) == "Edit A");
        c.H.Click(edit);
        c.H.Click(edit);
        var row = c.Form.FindRow(P + ":profiles:0:name")!;
        Assert.That(row.IsVisible, Is.False);
        Assert.That(c.Form.ScrollTo(P + ":profiles:0:name"), Is.True);
        c.H.Pump();
        Assert.That(row.IsVisible, Is.True);
    }, """{ "profiles": [ { "name": "A" } ] }""");

    [Test]
    public void Reloading_replaces_the_rows() => Run(c =>
    {
        var other = new JsonObject { ["retryCount"] = 9 };
        c.Form.Load(JsonNode.Parse(ManifestJson)!.AsObject(), other);
        c.H.Pump();
        Assert.That(((TextBox)c.Form.FindRow(P + ":retryCount")!.Editor).Text, Is.EqualTo("9"));
        Assert.That(c.Form.Document, Is.SameAs(other));
        Assert.That(c.Form.Rows.Count(r => r.FieldName == P + ":retryCount"), Is.EqualTo(1));
    });
}
