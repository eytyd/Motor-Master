// SPDX-License-Identifier: GPL-3.0-only
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class MotorWindow : Form
{
    // This reserved origin is answered entirely from memory. A stable origin keeps
    // localStorage available when the EXE is moved or replaced by a new build.
    const string Home = "https://demo.motor-master.invalid/";
    readonly WebView2 view;
    readonly byte[] page = Program.Read("index.html");
    const string ThemePrefix = "motor-theme:";
    bool english = true;
    readonly Dictionary<string, Icon> themeIcons = new Dictionary<string, Icon>(StringComparer.Ordinal);
    readonly Timer timeout = new Timer { Interval = 45000 };
    int testStage;

    internal MotorWindow(string runtime)
    {
        CoreWebView2Environment.SetLoaderDllFolderPath(runtime);
        Text = Program.Title;
        foreach (string theme in new[] { "yellow", "navy", "ice", "red" })
        {
            using (var data = new MemoryStream(Program.Read("motor-" + theme + ".ico"), false))
                themeIcons.Add(theme, new Icon(data, SystemInformation.IconSize));
        }
        Icon = themeIcons["yellow"];
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        using (var g = CreateGraphics())
        {
            float scale = g.DpiX / 96f;
            Size = new Size(Math.Min(area.Width, (int)(1480 * scale)), Math.Min(area.Height, (int)(980 * scale)));
            if (Width == area.Width || Height == area.Height) WindowState = FormWindowState.Maximized;
        }
        MinimumSize = new Size(720, 500);
        BackColor = Color.FromArgb(242, 245, 248);
        view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor, AllowExternalDrop = false };
        Controls.Add(view);
        if (Program.Testing)
        {
            ShowInTaskbar = false;
            Opacity = 0;
            timeout.Tick += delegate { StopWithError(new TimeoutException("Desktop test timed out.")); };
            timeout.Start();
        }
        Shown += Start;
        FormClosed += delegate {
            timeout.Dispose();
            foreach (Icon icon in themeIcons.Values) icon.Dispose();
        };
    }

    async void Start(object sender, EventArgs args)
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.DataDir, "Profile"));
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = true;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All,
                CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested += (s, e) =>
            {
                e.Response = e.Request.Uri == Home
                    ? env.CreateWebResourceResponse(new MemoryStream(page, false), 200, "OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store")
                    : env.CreateWebResourceResponse(null, 404, "Not Found", "");
            };
            core.NavigationStarting += (s, e) => { e.Cancel = e.Uri != Home; };
            core.NewWindowRequested += OpenReference;
            core.DownloadStarting += (s, e) => { e.Cancel = true; };
            core.WebMessageReceived += ReceiveMessage;
            core.NavigationCompleted += PageReady;
            core.Navigate(Home);
        }
        catch (Exception ex) { StopWithError(ex); }
    }

    void StopWithError(Exception ex)
    {
        if (IsDisposed) return;
        timeout.Stop();
        Program.Fail(ex);
        Close();
    }

    void OpenReference(object sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        Uri url;
        if (!e.IsUserInitiated || !Uri.TryCreate(e.Uri, UriKind.Absolute, out url) ||
            (url.Scheme != Uri.UriSchemeHttps && url.Scheme != Uri.UriSchemeHttp)) return;
        try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
        catch (Exception ex) { MessageBox.Show(this, (english ? "Cannot open reference.\n" : "无法打开资料链接。\n") + ex.Message, Text); }
    }

    async void ReceiveMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != Home) return;
        try
        {
            string message = e.TryGetWebMessageAsString();
            if (message == "motor-lang:en" || message == "motor-lang:zh")
            {
                english = message == "motor-lang:en";
                return;
            }
            if (message.StartsWith(ThemePrefix, StringComparison.Ordinal) && message.IndexOf('\n') < 0)
            {
                Icon icon;
                if (themeIcons.TryGetValue(message.Substring(ThemePrefix.Length), out icon)) Icon = icon;
                return;
            }
            // The page passes a suggested filename and text, never a target path.
            int split = message.IndexOf('\n');
            if (split < 1 || split > 120) return;
            string name = message.Substring(0, split);
            if (name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) return;
            bool project = name.EndsWith(".motor.json", StringComparison.OrdinalIgnoreCase);
            bool material = name.EndsWith(".mm-material.json", StringComparison.OrdinalIgnoreCase);
            bool dq = name.EndsWith(".mm-dq.csv", StringComparison.OrdinalIgnoreCase);
            bool steel = name.EndsWith(".mm-loss.csv", StringComparison.OrdinalIgnoreCase);
            bool slot = name.EndsWith(" · 槽内排布.svg", StringComparison.OrdinalIgnoreCase) || name.EndsWith(" · Slot layout.svg", StringComparison.OrdinalIgnoreCase);
            bool section = name.EndsWith(" · 电机截面.svg", StringComparison.OrdinalIgnoreCase) || name.EndsWith(" · Motor section.svg", StringComparison.OrdinalIgnoreCase);
            bool field = name.EndsWith(".mm-field.csv", StringComparison.OrdinalIgnoreCase);
            bool scan = name.EndsWith(".mm-cycle.csv", StringComparison.OrdinalIgnoreCase);
            bool cloud = name.EndsWith(" · 磁场分布.svg", StringComparison.OrdinalIgnoreCase) || name.EndsWith(" · Flux map.svg", StringComparison.OrdinalIgnoreCase);
            bool diagram = cloud || section || slot || name.EndsWith(" · 绕组排布.svg", StringComparison.OrdinalIgnoreCase) || name.EndsWith(" · Winding layout.svg", StringComparison.OrdinalIgnoreCase);
            if (!project && !material && !steel && !dq && !field && !scan && !diagram && !name.EndsWith(".txt", StringComparison.OrdinalIgnoreCase)) return;
            string contents = message.Substring(split + 1);
            const string dqHeader = "id_peak_A,iq_peak_A,status,psi_d_mWb,psi_q_mWb,Te_Nm,Ld_sec_uH,Lq_sec_uH,Ldd_inc_uH,Lqq_inc_uH,Ldq_inc_uH,B_tooth_T,B_stator_yoke_T,B_rotor_yoke_T\n";
            if (field || scan)
            {
                string header = field ? "id_A,iq_A,angle_deg,sdm_Br_T,sdm_Btheta_T,fem_Br_T,fem_Btheta_T\r\n" :
                    "angle_mech_deg,psiD_Wb,psiQ_Wb,psiD0_Wb,Ld_H,Lq_H,Ldd_H,Lqq_H,Ldq_H,nodes,residual,beyond_fraction\n";
                if (contents.Length > 524288 || !contents.StartsWith(header, StringComparison.Ordinal)
                    || !System.Text.RegularExpressions.Regex.IsMatch(contents.Substring(header.Length), @"\A[0-9eE+.,\r\n-]+\z")) return;
            }
            if (dq && (contents.Length > 786432 || !contents.StartsWith(dqHeader, StringComparison.Ordinal)
                || !System.Text.RegularExpressions.Regex.IsMatch(contents.Substring(dqHeader.Length), @"\A[0-9eE+.,\n-]+\z"))) return;
            if (steel && (contents.Length > 262144 || !contents.StartsWith("Hz,T,W/kg\n", StringComparison.Ordinal)
                || !System.Text.RegularExpressions.Regex.IsMatch(contents.Substring(10), @"\A[0-9eE+.,\n-]+\z"))) return;
            if (diagram && !contents.StartsWith("<svg ", StringComparison.Ordinal)) return;
            // Match the standalone material reader's text limit and JSON object envelope.
            if (material && (contents.Length > 262144 ||
                !contents.TrimStart('\uFEFF', ' ', '\t', '\r', '\n').StartsWith("{", StringComparison.Ordinal) ||
                !contents.TrimEnd().EndsWith("}", StringComparison.Ordinal))) return;
            // Leave the WebView callback before showing a modal dialog.
            await Task.Yield();
            if (IsDisposed) return;
            if (Program.Testing)
            {
                string file = project ? "check.motor.json" : material ? "check.mm-material.json" : steel ? "check.mm-loss.csv" : dq ? "check.mm-dq.csv" :
                    cloud ? "field.svg" : scan ? "check.mm-cycle.csv" : field ? "check.mm-field.csv" : section ? "section.svg" : slot ? "slot.svg" : diagram ? "check.svg" : "check.txt";
                File.WriteAllText(Path.Combine(Program.DataDir, file), contents);
                return;
            }
            using (var dialog = new SaveFileDialog {
                Title = english ? (project ? "Export project" : material ? "Export material set" : steel ? "Export loss table" : dq ? "Export Id–Iq grid" : cloud ? "Export flux map" : field ? "Export air-gap field" : scan ? "Export rotor scan" : section ? "Export motor section" :
                    slot ? "Export slot layout" : diagram ? "Export winding layout" : "Export report") :
                    project ? "导出项目" : material ? "导出材料组合" : steel ? "导出铁损表" : dq ? "导出电流图谱" : cloud ? "导出磁场分布" : field ? "导出气隙磁场" : scan ? "导出转角扫描" : section ? "导出电机截面" :
                    slot ? "导出槽内排布" : diagram ? "导出绕组排布" : "导出计算书", FileName = name,
                Filter = english ? (project ? "Motor Master project (*.motor.json)|*.motor.json" :
                    material ? "Material set (*.mm-material.json)|*.mm-material.json" :
                    steel ? "Steel losses (*.mm-loss.csv)|*.mm-loss.csv" : dq ? "Id–Iq grid (*.mm-dq.csv)|*.mm-dq.csv" :
                    field ? "Field (*.mm-field.csv)|*.mm-field.csv" : scan ? "Rotor scan (*.mm-cycle.csv)|*.mm-cycle.csv" :
                    diagram ? "Motor diagram (*.svg)|*.svg" : "Report (*.txt)|*.txt") :
                    project ? "Motor Master 项目 (*.motor.json)|*.motor.json" :
                    material ? "材料组合 (*.mm-material.json)|*.mm-material.json" :
                    steel ? "铁损表 (*.mm-loss.csv)|*.mm-loss.csv" : dq ? "电流图谱 (*.mm-dq.csv)|*.mm-dq.csv" :
                    field ? "气隙磁场 (*.mm-field.csv)|*.mm-field.csv" : scan ? "转角扫描 (*.mm-cycle.csv)|*.mm-cycle.csv" :
                    diagram ? "电机矢量图 (*.svg)|*.svg" : "计算书 (*.txt)|*.txt",
                DefaultExt = project ? "motor.json" : material ? "mm-material.json" : steel ? "mm-loss.csv" : dq ? "mm-dq.csv" : field ? "mm-field.csv" : scan ? "mm-cycle.csv" : diagram ? "svg" : "txt",
                SupportMultiDottedExtensions = true,
                OverwritePrompt = true, RestoreDirectory = true
            })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                File.WriteAllText(dialog.FileName, contents);
            }
        }
        catch (Exception ex)
        {
            if (Program.Testing) Console.Error.WriteLine(ex);
            else if (!IsDisposed) MessageBox.Show(this, (english ? "Could not export file.\n" : "无法导出文件。\n") + ex.Message, Text);
        }
    }

    async void PageReady(object sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        try
        {
            if (!e.IsSuccess) throw new InvalidOperationException(e.WebErrorStatus.ToString());
            if (!Program.Testing) return;
            var core = view.CoreWebView2;
            if (testStage++ == 0)
            {
                // Verify the actual running page, not just the assembly label.
                string language = await core.ExecuteScriptAsync(@"(() => {
                  const el = document.getElementById('language')
                  if (document.documentElement.lang !== 'en' || el?.value !== 'en') return false
                  const pending = [...document.querySelectorAll('#designKind option:disabled')]
                  if (pending.length !== 6 || pending.some(o => !/In development/i.test(o.label))) return false
                  el.value='zh'
                  el.dispatchEvent(new Event('change',{bubbles:true}))
                  return document.documentElement.lang === 'zh-CN'
                })()");
                if (language != "true") throw new InvalidDataException("Design option labels or language switch failed.");
                const string edition = "Beta 测试版";
                string expected = edition + "　v" + Program.Version;
                if (await core.ExecuteScriptAsync("document.querySelector('#rail .version').textContent === '" + expected + "'") != "true")
                    throw new InvalidDataException("Unexpected edition or version. Expected " + expected);
                string navigation = await core.ExecuteScriptAsync(@"(() => {
                  const rail = document.getElementById('rail')
                  if (!rail.querySelector('[data-act=""page:design""][aria-current=""page""]') ||
                      document.querySelector('[data-act=""page:pm""],[data-act=""page:ac""],[data-act=""page:manual""]') ||
                      document.getElementById('designKind')?.value !== 'pmsm' ||
                      !document.querySelector('[data-act=openExamples]') ||
                      !document.querySelector('[data-act=openSpecialist]')) return false
                  rail.querySelector('[data-act=""page:est""]').click()
                  return !!document.getElementById('answer')
                })()");
                if (navigation != "true") throw new InvalidDataException("Design navigation or estimate view missing.");
                string ready = await core.ExecuteScriptAsync(@"(() => {
                  const {db,dict,exp}=JSON.parse(document.getElementById('records').textContent)
                  return !document.getElementById('experience') && !document.getElementById('samples') &&
                    MMPMGradeDB.grades.some(g=>g.code==='35W270' && g.kind==='estimate') &&
                    MMPMMagnetDB.grades.some(g=>g.code==='N42SH' && g.kind==='estimate') &&
                    dict.parameters.length>0 && !db.samples.length && !db.models.length &&
                    !db.droneSamples?.length && !exp.design.length && !exp.stats.length && !exp.fits.length
                })()");
                if (ready != "true") throw new InvalidDataException("Unexpected data or controls in Beta.");
                foreach (string theme in new[] { "navy", "ice", "red", "yellow" })
                {
                    string applied = await core.ExecuteScriptAsync(
                        "document.querySelector('[data-act=theme]').click();" +
                        "document.querySelector('[data-act=\"palette:" + theme + "\"]').click();" +
                        "document.documentElement.dataset.theme === '" + theme + "'");
                    if (applied != "true") throw new InvalidDataException("Page theme change failed: " + theme);
                    for (int i = 0; i < 100 && Icon != themeIcons[theme]; i++) await Task.Delay(25);
                    if (Icon != themeIcons[theme]) throw new InvalidDataException("Theme icon change failed: " + theme);
                }
                string ok = await core.ExecuteScriptAsync(@"(() => {
                  const img = document.querySelector('.hero img')
                  if (document.title !== 'Motor Master' || !img?.naturalWidth ||
                      document.querySelector('.schematic').textContent.trim() ||
                      !document.querySelector('#answer').innerText.includes('35.696')) return false
                  document.querySelector('[data-act=save]').click()
                  document.querySelector('#pname').value = 'Desktop Check'
                  document.querySelector('#saveForm').requestSubmit()
                  return true
                })()");
                if (ok != "true") throw new InvalidDataException("Main screen check failed.");
                core.Reload();
                return;
            }
            if (await core.ExecuteScriptAsync("document.querySelector('#projectname').textContent") != "\"Desktop Check\"")
                throw new InvalidDataException("Project reload failed.");
            foreach (string action in new[] { "export", "report" })
            {
                await core.ExecuteScriptAsync("document.querySelector('[data-act=" + action + "]').click()");
                string path = Path.Combine(Program.DataDir, action == "export" ? "check.motor.json" : "check.txt");
                for (int i = 0; i < 100 && !File.Exists(path); i++) await Task.Delay(100);
                if (!File.ReadAllText(path).Contains(action == "export" ? "MotorMaster/20" : "35.696"))
                    throw new InvalidDataException(action + " failed.");
            }
            string machines = await core.ExecuteScriptAsync(@"(() => {
              const click = action => document.querySelector('[data-act=""' + action + '""]').click()
              const load = kind => { click('examples'); click('demo:' + kind) }
              const value = () => parseFloat(document.querySelector('.hero .metric').textContent)
              load('bldc')
              if (value() !== 2 || document.querySelector('#v_FN')) return false
              load('drone')
              if (value() !== 23184 || document.querySelector('#v_PN').value ||
                  !document.querySelector('.limits').textContent.includes('35.7143')) return false
              if (document.querySelector('#experience')) {
                load('analogy')
                const estimate = document.querySelector('#ref_NN')
                if (!estimate || !estimate.textContent.includes('1460') ||
                    document.querySelector('#v_NN').value || document.querySelector('#v_INOM').value) return false
              }
              load('assisted')
              const amps = document.querySelector('#v_INOM')
              if (amps.value || amps.placeholder !== '5' ||
                  document.querySelector('#v_SY_KELL').placeholder !== '6') return false
              load('outrunner')
              if (document.querySelector('#rotor').value !== 'outer' || document.querySelector('#v_DI') ||
                  document.querySelector('#v_DRI').value !== '61' || value() !== 0.5 ||
                  !document.querySelector('[data-result=DAVG] summary').textContent.includes('60.5')) return false
              load('maxTorque')
              if (Math.abs(value() - 1.43239) > .0001 ||
                  !document.querySelector('[data-torque=em] strong').textContent.includes('2 N·m')) return false
              load('battery')
              if (value() !== 22200 || document.querySelector('#v_NN').value ||
                  document.querySelector('#v_BV_MAX').value !== '6' ||
                  !document.querySelector('.speedcompare').textContent.includes('25200') ||
                  !document.querySelector('[data-result=TAUE] summary').textContent.includes('1.5') ||
                  !document.querySelector('[data-result=P0DC] summary').textContent.includes('17.6')) return false
              click('sect:winding')
              if (!document.querySelector('#v_RPH').value || !document.querySelector('#v_LPH').value ||
                  !document.querySelector('[data-result=TAUE] summary').textContent.includes('1.5')) return false
              click('page:design')
              const set = (id, val) => {
                const f = document.querySelector(id)
                f.value = val
                f.dispatchEvent(new Event(f.matches('select')?'change':'input',{bubbles:true}))
              }
              set('#d_KV',1000)
              set('[data-unit=d_BV_MAX]','S')
              set('#d_BV_MAX',6)
              if (document.querySelector('#d_NN').value || !document.querySelector('#solution').textContent.includes('25200')) return false
              set('#d_KV','')
              set('#d_BIMAX',40)
              set('#d_BPMAX',900)
              if (document.querySelector('#d_PN').value || !document.querySelector('#solution').textContent.includes('900 W')) return false
              click('page:est')
              load('axial')
              if (Math.abs(value() - 27.489) > .001) return false
              for (const name of ['2s1r','1s2r']) {
                const top = document.querySelector('#topology')
                top.value = name
                top.dispatchEvent(new Event('change',{bubbles:true}))
                if (Math.abs(value() - 54.978) > .001) return false
              }
              load('linear')
              if (value() !== 100 || document.querySelector('#v_NN')) return false
              click('page:design')
              if (document.querySelector('#designKind').value !== 'bldc') return false
              click('clearDesign')
              click('designWinding')
              click('windingPreset:tooth')
              if (document.querySelector('#d_NT').placeholder !== '20' ||
                  !document.querySelector('#windingDiagram').textContent.includes('ACcbBAacCBba')) return false
              click('saveWinding')
              click('wireLibrary')
              set('#wireSeries','gbFlat')
              click('wirePick:gbFlat_2800_1400')
              if (document.querySelector('#d_WIRE_R').value !== '0.5') return false
              click('designSlot')
              set('#d_SLOT_TOP',15)
              set('#d_SLOT_HEIGHT',35)
              set('#d_SLOT_LINER',0.25)
              set('#d_SLOT_COAT',0.07)
              if (!document.querySelector('#slotDiagram') || !document.querySelector('[data-act^=slotPick]')) return false
              click('saveSlot')
              click('designWork')
              const available = ['pmsm','bldc','im3','synrm']
              const pending = ['im1','syn','axial','linear','dc','step']
              const options = [...document.querySelector('#designKind').options]
              if (options.length !== available.length + pending.length ||
                  !available.every(id => options.some(o => o.value === id && !o.disabled && !o.label.includes('开发中'))) ||
                  !pending.every(id => options.some(o => o.value === id && o.disabled && o.label.includes('开发中')))) return false
              for (const id of ['synrm','im3']) {
                set('#designKind',id)
                const rotor = document.querySelector('#designRotor')
                if (document.querySelector('#designKind').value !== id || rotor?.value !== 'inner' ||
                    !rotor.querySelector('option[value=inner]:enabled') ||
                    !rotor.querySelector('option[value=outer]:disabled')?.label.includes('开发中')) return false
              }
              click('designDemo')
              return document.querySelector('#designKind').value === 'im3' &&
                     document.querySelector('#d_NN').value === '1440' &&
                     document.querySelector('#d_UN').value === '380' &&
                     document.querySelector('#solution').textContent.includes('5500 W')
            })()");
            if (machines != "true") throw new InvalidDataException("Machine profile test failed.");
            string diagramPath = Path.Combine(Program.DataDir, "check.svg");
            for (int i = 0; i < 100 && !File.Exists(diagramPath); i++) await Task.Delay(100);
            if (!File.ReadAllText(diagramPath).Contains("ACcbBAacCBba"))
                throw new InvalidDataException("Winding SVG export failed.");
            string slotPath = Path.Combine(Program.DataDir, "slot.svg");
            for (int i = 0; i < 100 && !File.Exists(slotPath); i++) await Task.Delay(100);
            if (!File.ReadAllText(slotPath).Contains("slotDiagram"))
                throw new InvalidDataException("Slot diagram export failed.");
            string example = await core.ExecuteScriptAsync(@"(() => {
              const kind = document.getElementById('designKind')
              kind.value = 'pmsm'
              kind.dispatchEvent(new Event('change',{bubbles:true}))
              document.querySelector('[data-act=openExamples]').click()
              document.querySelector('[data-act=""example:servo""]').click()
              return !!document.querySelector('#pm-root [data-pmf]')
            })()");
            if (example != "true") throw new InvalidDataException("Servo example did not open the PM editor.");
            const string sectionButton = "document.querySelector('[data-pma=svg]:enabled')";
            for (int i = 0; i < 100; i++)
            {
                if (await core.ExecuteScriptAsync("!!" + sectionButton) == "true") break;
                await Task.Delay(100);
            }
            await core.ExecuteScriptAsync(sectionButton + ".click()");
            string sectionPath = Path.Combine(Program.DataDir, "section.svg");
            for (int i = 0; i < 100 && !File.Exists(sectionPath); i++) await Task.Delay(100);
            string section = File.ReadAllText(sectionPath);
            if (!section.Contains("data-part=\"stator\"") || !section.Contains("data-part=\"rotor\"") ||
                !section.Contains("data-part=\"slots\"") || section.Contains("data-part=\"dimensions\"") || section.Contains("<text"))
                throw new InvalidDataException("Motor section export failed.");
            string material = await core.ExecuteScriptAsync(@"(() => {
              document.querySelector('[data-pma=materials]').click()
              const dialog = document.querySelector('#modal')
              const save = dialog.querySelector('#pm-mat-editor [data-mat=export]:enabled')
              if (!dialog.open || !save) return false
              save.click()
              if (dialog.open) dialog.querySelector('[data-act=close]').click()
              if (dialog.open) return false
              const text = MMPMMaterials.serialize(MMPMMaterials.example)
              return btoa(String.fromCharCode(...new TextEncoder().encode(text)))
            })()");
            if (material == "false" || material == "null")
                throw new InvalidDataException("Material editor export or close failed.");
            string materialPath = Path.Combine(Program.DataDir, "check.mm-material.json");
            for (int i = 0; i < 100 && !File.Exists(materialPath); i++) await Task.Delay(100);
            if (material != "\"" + Convert.ToBase64String(File.ReadAllBytes(materialPath)) + "\"")
                throw new InvalidDataException("Material JSON export differs from the example.");
            string lossCsv = await core.ExecuteScriptAsync(@"(() => {
              document.querySelector('[data-pma=losses]').click()
              const modal=document.querySelector('#modal')
              const mode=modal.querySelector('[data-loss=mode]')
              mode.value='table'
              mode.dispatchEvent(new Event('change',{bubbles:true}))
              modal.querySelector('[data-loss=example]').click()
              modal.querySelector('[data-loss=export]:enabled').click()
              modal.querySelector('[data-act=close]').click()
              return btoa(MMPMLosses.lossCSV(MMPMLosses.tableExample.lossTable))
            })()");
            string lossPath = Path.Combine(Program.DataDir, "check.mm-loss.csv");
            for (int i = 0; i < 100 && !File.Exists(lossPath); i++) await Task.Delay(100);
            if (lossCsv != "\"" + Convert.ToBase64String(File.ReadAllBytes(lossPath)) + "\"")
                throw new InvalidDataException("Steel table CSV export differs from the example.");
            string dqReady = await core.ExecuteScriptAsync(@"(() => {
              document.querySelector('[data-pma=""tab:map""]').click()
              document.querySelector('#pm-map [data-map=export]').click()
              document.querySelector('[data-pma=""tab:drawing""]').click()
              return true
            })()");
            string dqPath = Path.Combine(Program.DataDir, "check.mm-dq.csv");
            for (int i = 0; i < 100 && !File.Exists(dqPath); i++) await Task.Delay(100);
            if (dqReady != "true" || File.ReadAllLines(dqPath).Length < 26)
                throw new InvalidDataException("Id-Iq grid export failed.");
            string review = await core.ExecuteScriptAsync(@"(() => {
              const hit = (k, a='act') => document.querySelector('[data-'+a+'=""'+k+'""]').click()
              const shape = document.querySelector('[data-pmf=slotShape]')
              shape.value='trap'
              shape.dispatchEvent(new Event('input',{bubbles:true}))
              hit('review','pma')
              hit('confirm')
              if(document.querySelector('#d_SLOT_SHAPE').value!=='trap')return false
              const turns=document.querySelector('#d_NC').value
              hit('openSpecialist')
              hit('confirm')
              return document.querySelector('[data-pmf=turns]').value===turns &&
                 document.querySelectorAll('.pm-drawing svg text, [data-pma=dims]').length===0 &&
                 !!document.querySelector('.pm-drawing [data-part=slots]')
            })()");
            if (review != "true") throw new InvalidDataException("PM review round trip failed.");
            string back = await core.ExecuteScriptAsync(@"(() => {
              document.querySelector('#rail [data-act=""page:design""]').click()
              return document.getElementById('designKind')?.value === 'pmsm' &&
                document.getElementById('d_SLOT_SHAPE')?.value === 'trap'
            })()");
            if (back != "true") throw new InvalidDataException("Returning to the design form lost the PM review data.");
            // The desktop self-test always uses a fresh temporary WebView2 profile.
            await core.ExecuteScriptAsync(@"window.mmShelfTest=0;
              (async()=>{
                const imported=MMImport.parse('synthetic.mdb','[Self test magnet]\nMagnetRefTemp=20\nMagnetBrValue=1.18\nMagnetTempCoefBr=-0.1\nMagneturValue=1.05')
                const second=MMImport.parse('synthetic.amat',""$begin 'Test alloy'\nmass_density='7100kg_per_meter3'\n$end 'Test alloy'"")
                if(imported.records.length!==1||second.records.length!==1) throw Error()
                await MMShelf.add([...imported.records,...second.records])
                const rows=await MMShelf.list()
                if(rows.length!==2||!rows.some(m=>m.name==='Self test magnet'&&MMShelf.available(m))) throw Error()
                await MMShelf.clear(rows)
                if((await MMShelf.list()).length!==0) throw Error()
                window.mmShelfTest=1
              })().catch(()=>{window.mmShelfTest=-1})");
            string resultShelf = "0";
            for (int i = 0; i < 100 && resultShelf == "0"; i++)
            {
                await Task.Delay(80);
                resultShelf = await core.ExecuteScriptAsync("window.mmShelfTest");
            }
            if (resultShelf != "1") throw new InvalidDataException("Desktop private material database failed.");
            string library = await core.ExecuteScriptAsync(@"(() => {
              const hit=q=>document.querySelector(q).click()
              hit('#rail [data-act=""page:book""]')
              hit('[data-act=""lib:materials""]')
              if(document.querySelectorAll('#material-book [data-entry]').length!==53) return false
              if(document.querySelectorAll('#material-book [data-shelf]').length!==4 || !document.querySelector('[data-shelf=local]')) return false
              hit('[data-standard=modelica]')
              if(document.querySelectorAll('#material-book [data-row]').length!==17) return false
              hit('[data-shelf=research]')
              if(document.querySelectorAll('#material-book [data-row]').length!==MMExperiments.records.length || !MMExperiments.records.some(m=>m.verifiedLoss)) return false
              hit('[data-shelf=domestic]')
              if(document.querySelectorAll('#material-book [data-row]').length!==38 || !document.querySelector('[data-ms=request]') || document.querySelector('[data-ms=export]')) return false
              hit('[data-shelf=open]')
              hit('[data-standard=estimate]')
              hit('[data-entry=""cn-35w270""]')
              hit('[data-entry=""mm-n42sh""]')
              const pair=MMMaterialLibrary.pair('35W270','N42SH')
              if(!MMPMMaterials.validate(pair,60).ok) return false
              hit('[data-mb=pair]')
              hit('[data-mb=loss]')
              const json=MMPMMaterials.serialize(pair)
              const csv=MMPMLosses.lossCSV(MMMaterialLibrary.losses('35W270').lossTable)
              return btoa(String.fromCharCode(...new TextEncoder().encode(json)))+'|'+btoa(csv)
            })()");
            if (library == "false" || library == "null")
                throw new InvalidDataException("Material library preview failed.");
            bool pairSaved = false;
            for (int i = 0; i < 100; i++)
            {
                await Task.Delay(100);
                string outputs = Convert.ToBase64String(File.ReadAllBytes(materialPath)) + "|" +
                    Convert.ToBase64String(File.ReadAllBytes(lossPath));
                if (library == "\"" + outputs + "\"") { pairSaved = true; break; }
            }
            if (!pairSaved) throw new InvalidDataException("N42SH / 35W270 material or loss export mismatch.");
            Console.WriteLine("PASS: Motor Master " + Application.ProductVersion + ", WebView2 " + core.Environment.BrowserVersionString +
                ", four theme icons, 53 engineering estimates, 17 Modelica records, CC BY measurements, private IndexedDB add/list/delete for synthetic .mdb and .amat, N42SH and 35W270 exports, calculation, save/reload, project JSON, material JSON, steel CSV, Id-Iq CSV and report exports, BLDC maximum torque and limits without ratings, 6S, winding settings, slot filling and recommendations, winding, slot and PM section SVG export, no-load results, rated current, back EMF, input previews, inner and outer rotor, axial and linear profiles.");
            Close();
        }
        catch (Exception ex) { StopWithError(ex); }
    }
}
