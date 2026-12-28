// SPDX-License-Identifier: GPL-3.0-only
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Windows.Forms;

[assembly: AssemblyTitle("Motor Master")]
[assembly: AssemblyProduct("Motor Master")]
[assembly: AssemblyDescription("Motor Master")]
// Keep the numeric Windows build increasing across preview and beta releases.
[assembly: AssemblyVersion("1.1.0.40")]
[assembly: AssemblyFileVersion("1.1.0.40")]
[assembly: AssemblyInformationalVersion(Program.Version)]

internal static class Program
{
    internal const string Title = "Motor Master";
    internal const string Version = "1.1.0-beta.7";
    internal static bool Testing;
    internal static string DataDir;

    [STAThread]
    static int Main(string[] args)
    {
        Testing = args.Length == 1 && args[0] == "--self-test";
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            DataDir = Testing
                ? Path.Combine(Path.GetTempPath(), "MotorMaster-test-" + Guid.NewGuid().ToString("N"))
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Title);
            if (Testing) Console.WriteLine(DataDir);
            string runtime = Path.Combine(DataDir, "WebView2-1.0.3179.45");
            Directory.CreateDirectory(runtime);
            foreach (string name in new[] { "WebView2Loader.dll", "LICENSE.txt", "NOTICE.txt" })
                InstallResource(runtime, name);
            AppDomain.CurrentDomain.AssemblyResolve += ResolveWebView;
            Run(runtime);
        }
        catch (Exception ex) { Fail(ex); }
        return Environment.ExitCode;
    }

    // Keep the WebView types out of Main's JIT compilation until the resolver is installed.
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run(string runtime)
    {
        using (var window = new MotorWindow(runtime)) Application.Run(window);
    }

    static Assembly ResolveWebView(object sender, ResolveEventArgs args)
    {
        string name = new AssemblyName(args.Name).Name;
        if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
        return Assembly.Load(Read(name + ".dll"));
    }

    internal static byte[] Read(string name)
    {
        using (var input = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var data = new MemoryStream())
        {
            if (input == null) throw new InvalidDataException(name);
            input.CopyTo(data);
            return data.ToArray();
        }
    }

    static void InstallResource(string folder, string name)
    {
        byte[] contents = Read(name);
        string path = Path.Combine(folder, name);
        if (File.Exists(path) && File.ReadAllBytes(path).SequenceEqual(contents)) return;
        string part = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllBytes(part, contents);
            if (File.Exists(path)) File.Replace(part, path, null);
            else File.Move(part, path);
        }
        catch (IOException)
        {
            // Two instances may start at the same time.
            if (!File.Exists(path) || !File.ReadAllBytes(path).SequenceEqual(contents)) throw;
        }
        finally { if (File.Exists(part)) File.Delete(part); }
    }

    internal static void Fail(Exception ex)
    {
        Environment.ExitCode = 1;
        if (Testing) Console.Error.WriteLine(ex);
        else MessageBox.Show("Cannot start Motor Master. Check the Edge WebView2 runtime and access to your user folder.\n无法启动 Motor Master。请确认已安装 Microsoft Edge WebView2 运行时，" +
            "且本机用户目录可以写入。\n\n" + ex.GetBaseException().Message,
            Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}
