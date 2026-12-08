using System.Text.Json;
using MindAttic.Components.Tokens;

// Writes MaPalette.Dark and MaPalette.Light as CSS hex to palette.json:
// {"names": [...], "themes": {"dark": {name: hex}, "light": {...}}}, in MaPalette.Names order.
// Usage: MindAttic.Components.Tokens.Export [--out <path>]
// The default path is electron/MindAttic.Components.Electron.Tokens/generated/palette.json in this repo.

string? outPath = null;
for (var i = 0; i < args.Length; i++)
{
    if (args[i] == "--out" && i + 1 < args.Length)
    {
        outPath = args[++i];
    }
    else
    {
        Console.Error.WriteLine($"Unknown argument '{args[i]}'. Usage: MindAttic.Components.Tokens.Export [--out <path>]");
        return 2;
    }
}

outPath ??= DefaultOutPath();
outPath = Path.GetFullPath(outPath);
Directory.CreateDirectory(Path.GetDirectoryName(outPath)!);

using (var stream = new MemoryStream())
{
    using (var json = new Utf8JsonWriter(stream, new JsonWriterOptions { Indented = true, NewLine = "\n" }))
    {
        json.WriteStartObject();
        json.WriteStartArray("names");
        foreach (var name in MaPalette.Names)
        {
            json.WriteStringValue(name);
        }

        json.WriteEndArray();
        json.WriteStartObject("themes");
        foreach (var palette in MaPalette.All)
        {
            json.WriteStartObject(palette.Name.ToLowerInvariant());
            foreach (var name in MaPalette.Names)
            {
                json.WriteString(name, palette[name].ToCssHex());
            }

            json.WriteEndObject();
        }

        json.WriteEndObject();
        json.WriteEndObject();
    }

    stream.WriteByte((byte)'\n');
    File.WriteAllBytes(outPath, stream.ToArray());
}

Console.WriteLine($"Wrote {MaPalette.Names.Count} tokens x {MaPalette.All.Count} themes to {outPath}");
return 0;

static string DefaultOutPath()
{
    for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
    {
        if (File.Exists(Path.Combine(dir.FullName, "MindAttic.Components.slnx")))
        {
            return Path.Combine(dir.FullName, "electron", "MindAttic.Components.Electron.Tokens", "generated", "palette.json");
        }
    }

    throw new InvalidOperationException("MindAttic.Components.slnx was not found above the tool; pass --out <path>.");
}
