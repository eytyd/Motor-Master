# Motor Master

**Design and evaluate electric motors offline.** Enter shaft power, speed and supply voltage. Compare motor cross sections, inspect winding layouts and see how a change in geometry affects current, losses and voltage margin.

**v1.1.0-beta.7** · [Releases](https://github.com/eytyd/Motor-Master/releases) · [Quick start](docs/quick-start.md#english) · [Build from source](#build-from-source) · [Chinese edition](README.zh-CN.md) · [GPL-3.0-only](LICENSE)

![Motor Master showing a 1 kW industrial servo, its 18-slot cross section and three candidate designs](docs/images/servo-en.png)

*The industrial servo example models a 1 kW motor running at 3,000 rpm on a 48 V DC bus. The first candidate has 18 slots and 16 poles, with a shaft torque of 3.183 N·m and an electrical frequency of 400 Hz.*

## Get Motor Master

Motor Master runs in English or Chinese. Both editions work offline and include seven example projects, SVG drawings, calculation reports and an illustrated guide in Chinese.

Look for **v1.1.0-beta.7** under [Releases](https://github.com/eytyd/Motor-Master/releases) and expand **Assets**. If the packages are not listed yet, [build the web app from source](#build-from-source).

| Edition | File to download | How to run it |
| --- | --- | --- |
| Web | `Motor-Master-1.1.0-beta.7-Web.zip` | Extract the ZIP and open `Motor Master.html` in Edge or Chrome. No server or Node.js installation is needed. |
| Windows x64 | `Motor-Master-1.1.0-beta.7-Windows-x64.zip` | Extract the entire ZIP and run `Motor Master.exe`. This unsigned beta requires .NET Framework 4.8 and the Microsoft Edge WebView2 Runtime. |

GitHub's **Code → Download ZIP** gives you the source tree. For the ready-to-run app, choose one of the two packages above. Look for `-source.zip` for the matching build source, `-materials.zip` for the standalone library and `SHA256SUMS.txt` to check your download. You can also read the [illustrated guide in Chinese](docs/user-guide.md) here on GitHub.

## Try a 1 kW servo

1. Choose **New motor design → Browse examples → Industrial servo**. The example opens without overwriting the values in your input form.
2. Select candidate **01** in **Compare designs**, then click **Set baseline**. Select another row and compare the stack length, slot fill, voltage margin and copper loss.
3. Open **Winding & slot** to inspect the winding layout. Choose **Manual review** to check the operating point and slot fill for the surface-mounted design.
4. Click **Save project**, then **Export** to keep a `.motor.json` backup. Importing a project replaces the current draft. Browser and desktop storage are separate.

For a second experiment, change the DC bus voltage while keeping the shaft power and speed fixed. Which designs still meet the voltage limit? Use **Back to inputs** or press **Esc** to return to the form.

## Supported motors

The first public beta focuses on permanent magnet synchronous motors and brushless DC motors. It also includes two inner-rotor AC motor workflows, 22 calculators, wire selection tools and a separate **Motor analysis** workspace.

| Motor type | Rotor position | What to explore |
| --- | --- | --- |
| Permanent magnet synchronous (PMSM) | Inner or outer | Industrial servo, frameless torque motor, flat and V-shaped interior magnets |
| Brushless DC (BLDC) | Inner or outer | RC outrunner, six-step drive, phase current and DC bus current |
| Three-phase squirrel-cage induction | Inner | Pole count, supply frequency, slip and operating point |
| Synchronous reluctance (SynRM) | Inner | Flux barriers, winding constraints and magnetic field calculations |

**Model limits.** Use the results for preliminary sizing and comparisons. Verify efficiency, temperature rise, demagnetization and mechanical strength independently with the intended materials and operating conditions before building or energizing a prototype. The beta excludes proprietary catalogs and vendor performance tables. Some advanced interior permanent magnet loss maps require those tables and are unavailable. The AC field solver defaults to a Modelica M350-50A fit. See [model assumptions and limits](docs/models.md) (in Chinese).

## Materials and measurements

Open **Reference → Material library** to browse **110 public records**. The library keeps engineering estimates, published models and experimental measurements separate.

| Collection | What's included |
| --- | --- |
| Open standards | 53 engineering estimates and 17 [Modelica records](third-party/modelica-notices.txt) |
| Research data | 40 experimental records, including measured losses and magnetic hysteresis loops |
| Chinese grades | 38 references from four suppliers. These references have no solver parameters and are excluded from the public record count. |
| Private • local | Import selected records from authorized Motor-CAD INI `.mdb` or Maxwell text `.amat` files for local trials. Imported records stay out of public packages and project exports. |

### Compare two electrical steels

In the servo example, open **Materials & magnetic circuit**. Select **35W270**, choose **50W470** under **Compare with**, and set **Loss frequency** to **400 Hz**. The magnetization curves nearly overlap, but the loss estimates diverge. At 1.501 T the models predict **42.93 W/kg** and **83.85 W/kg**, respectively.

![Estimated B–H curves and specific losses for 35W270 and 50W470 at 400 Hz](docs/images/steel-comparison-en.png)

These curves are engineering estimates. Use loss estimates above 400 Hz only for sensitivity studies. To explore measured data, open **Research data**, select **UFSC RD · 0 MPa** and look up the specific loss at 50 Hz. The UFSC loss tables cover 50–100 Hz within the measured flux range. Dynamic loops are for inspection only.

[Materials and data exchange](docs/material-library.md#english) · [Experimental data](docs/experiments.md#english) · [Private library](docs/private-materials.md#english) · [Magnet models](docs/magnet-model.md#english-summary)

## Build from source

Use Node.js 24 and run these commands from the repository root. The web build and calculation tests use Node.js built-in modules and require no npm packages or external database.

```sh
node workbench/build.cjs
node workbench/release/examples.cjs
node tools/verify.cjs
node tools/test.cjs smoke
```

Open `Motor Master v1.1.0-beta.7/beta/Motor Master.html` in Edge or Chrome. The same folder contains the example projects, drawings, reports and offline guide.

- Run `node tools/test.cjs all` for the full calculation test suite. The [testing guide](docs/testing.md) also covers browser tests.
- Run `node workbench/material-pack.cjs --build` to regenerate the public library in `dist/Materials`.
- On Windows, run `.\workbench\windows\build.ps1` in PowerShell to build the desktop app. The first build downloads the WebView2 SDK. See the [Windows build guide](docs/windows.md) for prerequisites and offline builds.

## Why I built Motor Master

Hi, I'm **eytyd**. The motor in the logo is the first one I ever designed and built. I liked it so much that I made four color versions of the logo.

<p align="center">
  <img src="workbench/assets/01-%E8%97%8F%E8%93%9D%E6%A9%99.svg" width="21%" alt="Motor Master in navy and orange">
  <img src="workbench/assets/02-%E5%86%B0%E5%B7%9D%E8%93%9D.svg" width="21%" alt="Motor Master in ice blue">
  <img src="workbench/assets/03-%E5%B7%A5%E4%B8%9A%E9%BB%84.svg" width="21%" alt="Motor Master in industrial yellow">
  <img src="workbench/assets/04-%E6%9C%B1%E7%A0%82%E7%BA%A2.svg" width="21%" alt="Motor Master in red">
</p>

I built Motor Master and wrote much of the documentation with help from ChatGPT because I wanted engineers, teachers and students to have a free, lightweight way to explore motor design. I also wanted the calculators I reach for most often to live alongside the design itself.

One question keeps me working on this project. **If you handed me a motor and a few measurements, how much of its original design could I reconstruct?** That's a goal for the future. I'd also like to build an open database of real motors and an AI assistant specifically for people who work with them.

If you know of open datasets for electrical steels, magnets or motors that have actually been built, I'd love to hear from you. Please send a link to the source and its license through [Issues](https://github.com/eytyd/Motor-Master/issues). Thank you for trying Motor Master.

## Feedback and contributions

[Open an issue](https://github.com/eytyd/Motor-Master/issues) with the version, motor type, input values and units, steps to reproduce, and expected and observed results. An example that starts from one of the seven included projects is especially useful. Please use synthetic or anonymized data.

See the [contribution guide](CONTRIBUTING.md#feedback-and-contributions) for calculation tests and data sources. Report security or privacy concerns through the [private reporting channel](SECURITY.md#private-reporting).

## License and corresponding source

Motor Master's original code is licensed under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). The software comes without warranty to the extent permitted by law. See [NOTICE.md](NOTICE.md) for the logo terms and third-party attributions, including the CC BY 4.0 measurements and BSD-3-Clause Modelica data.

The [Windows packaging script](tools/package-windows.ps1) bundles `LICENSE`, `NOTICE.md` and the complete corresponding source in `Source/Motor-Master-1.1.0-beta.7-source.zip`. Keep these files together when redistributing the package. If you distribute a modified build, document the changes and dates and provide the corresponding source and build scripts under the license.
