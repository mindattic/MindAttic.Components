using System.Runtime.InteropServices;

namespace MindAttic.Components.WebView2.Host.Dialogs;

/// <summary>A file type the open and save dialogs offer: <c>{ name, extensions: ["md"] }</c>, "*" for any.</summary>
internal sealed class FileFilter
{
    public string Name { get; init; } = "";
    public string[] Extensions { get; init; } = [];
}

/// <summary>The page's OpenFileOptions (@mindattic/electron-bridge).</summary>
internal sealed class OpenFileOptions
{
    public string? Title { get; init; }
    public string? DefaultPath { get; init; }
    public FileFilter[] Filters { get; init; } = [];
    public bool Multiple { get; init; }
    public bool Directory { get; init; }
}

/// <summary>The page's SaveFileOptions (@mindattic/electron-bridge).</summary>
internal sealed class SaveFileOptions
{
    public string? Title { get; init; }
    public string? DefaultPath { get; init; }
    public FileFilter[] Filters { get; init; } = [];
}

/// <summary>The page's MessageBoxOptions (@mindattic/electron-bridge).</summary>
internal sealed class MessageBoxOptions
{
    public string? Type { get; init; }
    public string? Title { get; init; }
    public string Message { get; init; } = "";
    public string? Detail { get; init; }
    public string[] Buttons { get; init; } = [];
    public int? DefaultId { get; init; }
    public int? CancelId { get; init; }
}

/// <summary>
/// The Windows common item dialogs and a task dialog, as the Tauri kit's dialogs.rs shows them, through COM and Win32 so
/// the host needs no UI framework. Each runs on a single-threaded apartment thread of its own, modal to the owner
/// window, so the window's own thread keeps painting and answering the page.
/// </summary>
internal static class NativeDialogs
{
    private const uint ForceFileSystem = 0x40;
    private const uint PickFolders = 0x20;
    private const uint AllowMultiSelect = 0x200;
    private const uint FileSystemPath = 0x80058000;
    private const int Cancelled = unchecked((int)0x800704C7);

    /// <summary>The first button's ID; the buttons are numbered from it so none is taken for IDCANCEL.</summary>
    private const int FirstButton = 100;
    private const int IdCancel = 2;

    private static readonly Guid FileOpenDialogClass = new("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7");
    private static readonly Guid FileSaveDialogClass = new("C0B4E2F3-BA21-4773-8DBA-335EC946EB8B");

    /// <summary>Runs <paramref name="job"/> on a single-threaded apartment thread of its own and answers its result.</summary>
    public static Task<T> OnOwnThread<T>(Func<T> job)
    {
        var done = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            try { done.SetResult(job()); }
            catch (Exception error) { done.SetException(error); }
        })
        {
            IsBackground = true,
            Name = "WebShellHost dialog",
        };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return done.Task;
    }

    /// <summary>The chosen paths; empty when cancelled.</summary>
    public static string[] OpenFile(nint owner, OpenFileOptions options)
    {
        var dialog = (IFileOpenDialog)Create(FileOpenDialogClass);
        try
        {
            Check(dialog.GetOptions(out var flags));
            flags |= ForceFileSystem;
            if (options.Multiple) flags |= AllowMultiSelect;
            if (options.Directory) flags |= PickFolders;
            Check(dialog.SetOptions(flags));
            Prepare((IFileDialog)dialog, options.Title, options.DefaultPath, options.Filters);
            var shown = dialog.Show(owner);
            if (shown == Cancelled) return [];
            Check(shown);
            Check(dialog.GetResults(out var items));
            try
            {
                Check(items.GetCount(out var count));
                var paths = new string[count];
                for (uint index = 0; index < count; index++)
                {
                    Check(items.GetItemAt(index, out var item));
                    paths[index] = PathOf(item);
                }
                return paths;
            }
            finally { Marshal.ReleaseComObject(items); }
        }
        finally { Marshal.ReleaseComObject(dialog); }
    }

    /// <summary>The chosen path; null when cancelled.</summary>
    public static string? SaveFile(nint owner, SaveFileOptions options)
    {
        var dialog = (IFileDialog)Create(FileSaveDialogClass);
        try
        {
            Check(dialog.GetOptions(out var flags));
            Check(dialog.SetOptions(flags | ForceFileSystem));
            if (options.Filters.FirstOrDefault()?.Extensions.FirstOrDefault() is { } extension && extension != "*")
                Check(dialog.SetDefaultExtension(extension));
            Prepare(dialog, options.Title, options.DefaultPath, options.Filters);
            var shown = dialog.Show(owner);
            if (shown == Cancelled) return null;
            Check(shown);
            Check(dialog.GetResult(out var item));
            return PathOf(item);
        }
        finally { Marshal.ReleaseComObject(dialog); }
    }

    /// <summary>
    /// A task dialog with the buttons named, as Electron's showMessageBox; answers the index of the button pressed, or
    /// the cancel button's (else 0) when the box is closed.
    /// </summary>
    public static int Message(nint owner, MessageBoxOptions options)
    {
        var labels = options.Buttons.Length == 0 ? ["OK"] : options.Buttons;
        var strings = new List<nint>();
        nint Text(string? text)
        {
            if (text is null) return 0;
            var pointer = Marshal.StringToHGlobalUni(text);
            strings.Add(pointer);
            return pointer;
        }

        var buttonSize = sizeof(int) + nint.Size;
        var buttons = Marshal.AllocHGlobal(buttonSize * labels.Length);
        try
        {
            for (var index = 0; index < labels.Length; index++)
            {
                Marshal.WriteInt32(buttons, index * buttonSize, FirstButton + index);
                Marshal.WriteIntPtr(buttons, index * buttonSize + sizeof(int), Text(labels[index]));
            }
            var config = new TaskDialogConfig
            {
                Size = (uint)Marshal.SizeOf<TaskDialogConfig>(),
                Parent = owner,
                Flags = AllowDialogCancellation | PositionRelativeToWindow,
                WindowTitle = Text(options.Title),
                MainIcon = options.Type switch
                {
                    "info" => InformationIcon,
                    "warning" => WarningIcon,
                    "error" => ErrorIcon,
                    _ => 0,
                },
                MainInstruction = Text(options.Message),
                Content = Text(options.Detail),
                ButtonCount = (uint)labels.Length,
                Buttons = buttons,
                DefaultButton = FirstButton + (options.DefaultId is { } id && id >= 0 && id < labels.Length ? id : 0),
            };
            int pressed;
            using (CommonControls6.Enter())
                Check(TaskDialogIndirect(ref config, out pressed, 0, 0));
            var cancel = options.CancelId is { } c && c >= 0 && c < labels.Length ? c : 0;
            return pressed == IdCancel ? cancel : Math.Clamp(pressed - FirstButton, 0, labels.Length - 1);
        }
        finally
        {
            Marshal.FreeHGlobal(buttons);
            foreach (var pointer in strings) Marshal.FreeHGlobal(pointer);
        }
    }

    private static object Create(Guid classId) =>
        Activator.CreateInstance(Type.GetTypeFromCLSID(classId, throwOnError: true)!)
        ?? throw new WebShellRefusal("The file dialog could not be created.");

    private static void Check(int result)
    {
        if (result < 0) throw new WebShellRefusal(Marshal.GetExceptionForHR(result)?.Message ?? $"The dialog failed (0x{result:X8}).");
    }

    /// <summary>Title, filters and starting folder or name, common to both file dialogs.</summary>
    private static void Prepare(IFileDialog dialog, string? title, string? defaultPath, FileFilter[] filters)
    {
        if (title is not null) Check(dialog.SetTitle(title));
        if (filters.Length > 0)
        {
            var specs = filters
                .Select(filter => new FilterSpec
                {
                    Name = filter.Name,
                    Spec = string.Join(';', filter.Extensions.Select(extension => extension == "*" ? "*.*" : $"*.{extension}")),
                })
                .ToArray();
            Check(dialog.SetFileTypes((uint)specs.Length, specs));
        }
        if (string.IsNullOrEmpty(defaultPath)) return;
        var isFolder = System.IO.Directory.Exists(defaultPath);
        var folder = isFolder ? defaultPath : Path.GetDirectoryName(defaultPath);
        var name = isFolder ? null : Path.GetFileName(defaultPath);
        if (!string.IsNullOrEmpty(folder) && System.IO.Directory.Exists(folder))
        {
            var shellItem = typeof(IShellItem).GUID;
            Check(SHCreateItemFromParsingName(Path.GetFullPath(folder), 0, ref shellItem, out var item));
            try { Check(dialog.SetFolder(item)); }
            finally { Marshal.ReleaseComObject(item); }
        }
        if (!string.IsNullOrEmpty(name)) Check(dialog.SetFileName(name));
    }

    private static string PathOf(IShellItem item)
    {
        try
        {
            Check(item.GetDisplayName(FileSystemPath, out var name));
            try { return Marshal.PtrToStringUni(name) ?? ""; }
            finally { Marshal.FreeCoTaskMem(name); }
        }
        finally { Marshal.ReleaseComObject(item); }
    }

    private const int AllowDialogCancellation = 0x0008;
    private const int PositionRelativeToWindow = 0x1000;
    private const nint WarningIcon = 0xFFFF;
    private const nint ErrorIcon = 0xFFFE;
    private const nint InformationIcon = 0xFFFD;

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    private struct TaskDialogConfig
    {
        public uint Size;
        public nint Parent;
        public nint Instance;
        public int Flags;
        public int CommonButtons;
        public nint WindowTitle;
        public nint MainIcon;
        public nint MainInstruction;
        public nint Content;
        public uint ButtonCount;
        public nint Buttons;
        public int DefaultButton;
        public uint RadioButtonCount;
        public nint RadioButtons;
        public int DefaultRadioButton;
        public nint VerificationText;
        public nint ExpandedInformation;
        public nint ExpandedControlText;
        public nint CollapsedControlText;
        public nint FooterIcon;
        public nint Footer;
        public nint Callback;
        public nint CallbackData;
        public uint Width;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct FilterSpec
    {
        [MarshalAs(UnmanagedType.LPWStr)] public string Name;
        [MarshalAs(UnmanagedType.LPWStr)] public string Spec;
    }

    [DllImport("comctl32.dll", ExactSpelling = true)]
    private static extern int TaskDialogIndirect(ref TaskDialogConfig config, out int button, nint radioButton, nint verificationChecked);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern int SHCreateItemFromParsingName(string path, nint bindContext, ref Guid interfaceId, out IShellItem item);

    /// <summary>
    /// Common Controls 6, which TaskDialogIndirect is only in, activated for the calling thread from the manifest shell32
    /// carries (resource 124), so it works whether or not the app's own manifest names it.
    /// </summary>
    private sealed class CommonControls6 : IDisposable
    {
        private const uint ResourceNameValid = 0x008;
        private const uint AssemblyDirectoryValid = 0x004;
        private static readonly Lazy<nint> Context = new(CreateContext);

        private readonly nint _cookie;

        private CommonControls6(nint cookie) => _cookie = cookie;

        public static CommonControls6 Enter()
        {
            nint cookie = 0;
            if (Context.Value is var context && context != -1 && !ActivateActCtx(context, out cookie)) cookie = 0;
            return new CommonControls6(cookie);
        }

        public void Dispose()
        {
            if (_cookie != 0) DeactivateActCtx(0, _cookie);
        }

        private static nint CreateContext()
        {
            var context = new ActivationContext
            {
                Size = (uint)Marshal.SizeOf<ActivationContext>(),
                Flags = ResourceNameValid | AssemblyDirectoryValid,
                Source = "shell32.dll",
                AssemblyDirectory = Environment.SystemDirectory,
                ResourceName = 124,
            };
            return CreateActCtx(ref context);
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct ActivationContext
        {
            public uint Size;
            public uint Flags;
            public string Source;
            public ushort ProcessorArchitecture;
            public ushort LanguageId;
            public string AssemblyDirectory;
            public nint ResourceName;
            public string? ApplicationName;
            public nint Module;
        }

        [DllImport("kernel32.dll", EntryPoint = "CreateActCtxW", CharSet = CharSet.Unicode, ExactSpelling = true)]
        private static extern nint CreateActCtx(ref ActivationContext context);

        [DllImport("kernel32.dll", ExactSpelling = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool ActivateActCtx(nint context, out nint cookie);

        [DllImport("kernel32.dll", ExactSpelling = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DeactivateActCtx(uint flags, nint cookie);
    }

    [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItem
    {
        [PreserveSig] int BindToHandler(nint bindContext, ref Guid handler, ref Guid interfaceId, out nint result);
        [PreserveSig] int GetParent(out IShellItem parent);
        [PreserveSig] int GetDisplayName(uint form, out nint name);
        [PreserveSig] int GetAttributes(uint mask, out uint attributes);
        [PreserveSig] int Compare(IShellItem other, uint hint, out int order);
    }

    [ComImport, Guid("b63ea76d-1f85-456f-a19c-48159efa858b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItemArray
    {
        [PreserveSig] int BindToHandler(nint bindContext, ref Guid handler, ref Guid interfaceId, out nint result);
        [PreserveSig] int GetPropertyStore(int flags, ref Guid interfaceId, out nint store);
        [PreserveSig] int GetPropertyDescriptionList(nint key, ref Guid interfaceId, out nint list);
        [PreserveSig] int GetAttributes(int flags, uint mask, out uint attributes);
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetItemAt(uint index, out IShellItem item);
        [PreserveSig] int EnumItems(out nint items);
    }

    // COM interop does not inherit an interface's methods into its vtable, so IFileOpenDialog repeats IFileDialog's.
    [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IFileDialog
    {
        [PreserveSig] int Show(nint owner);
        [PreserveSig] int SetFileTypes(uint count, [MarshalAs(UnmanagedType.LPArray)] FilterSpec[] specs);
        [PreserveSig] int SetFileTypeIndex(uint index);
        [PreserveSig] int GetFileTypeIndex(out uint index);
        [PreserveSig] int Advise(nint events, out uint cookie);
        [PreserveSig] int Unadvise(uint cookie);
        [PreserveSig] int SetOptions(uint options);
        [PreserveSig] int GetOptions(out uint options);
        [PreserveSig] int SetDefaultFolder(IShellItem folder);
        [PreserveSig] int SetFolder(IShellItem folder);
        [PreserveSig] int GetFolder(out IShellItem folder);
        [PreserveSig] int GetCurrentSelection(out IShellItem item);
        [PreserveSig] int SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
        [PreserveSig] int GetFileName(out nint name);
        [PreserveSig] int SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
        [PreserveSig] int SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
        [PreserveSig] int SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
        [PreserveSig] int GetResult(out IShellItem item);
        [PreserveSig] int AddPlace(IShellItem item, int place);
        [PreserveSig] int SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string extension);
        [PreserveSig] int Close(int result);
        [PreserveSig] int SetClientGuid(ref Guid guid);
        [PreserveSig] int ClearClientData();
        [PreserveSig] int SetFilter(nint filter);
    }

    [ComImport, Guid("d57c7288-d4ad-4768-be02-9d969532d960"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IFileOpenDialog
    {
        [PreserveSig] int Show(nint owner);
        [PreserveSig] int SetFileTypes(uint count, [MarshalAs(UnmanagedType.LPArray)] FilterSpec[] specs);
        [PreserveSig] int SetFileTypeIndex(uint index);
        [PreserveSig] int GetFileTypeIndex(out uint index);
        [PreserveSig] int Advise(nint events, out uint cookie);
        [PreserveSig] int Unadvise(uint cookie);
        [PreserveSig] int SetOptions(uint options);
        [PreserveSig] int GetOptions(out uint options);
        [PreserveSig] int SetDefaultFolder(IShellItem folder);
        [PreserveSig] int SetFolder(IShellItem folder);
        [PreserveSig] int GetFolder(out IShellItem folder);
        [PreserveSig] int GetCurrentSelection(out IShellItem item);
        [PreserveSig] int SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
        [PreserveSig] int GetFileName(out nint name);
        [PreserveSig] int SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
        [PreserveSig] int SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
        [PreserveSig] int SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
        [PreserveSig] int GetResult(out IShellItem item);
        [PreserveSig] int AddPlace(IShellItem item, int place);
        [PreserveSig] int SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string extension);
        [PreserveSig] int Close(int result);
        [PreserveSig] int SetClientGuid(ref Guid guid);
        [PreserveSig] int ClearClientData();
        [PreserveSig] int SetFilter(nint filter);
        [PreserveSig] int GetResults(out IShellItemArray items);
        [PreserveSig] int GetSelectedItems(out IShellItemArray items);
    }
}
