# Motor Master

**1.1.0-beta.7 · First public beta**　[中文](README.md)　[Quick start](docs/quick-start.md)　[Windows](docs/windows.md)

Motor Master is a bilingual offline workbench for sizing motors, laying out windings, comparing cross sections and reviewing calculated operating points. The first test focuses on PMSM and BLDC. Cage induction and synchronous reluctance support inner rotors only.

![Design workspace with a sample motor cross section](docs/images/design.png)

## Try the public beta

Open **Releases → v1.1.0-beta.7** in this repository. Extract either the Windows x64 ZIP and launch **Motor Master.exe**, or the Web ZIP and open **Motor Master.html** in Edge or Chrome. Neither requires Node.js. The unsigned desktop application needs .NET Framework 4.8 and WebView2 Runtime. Compare file hashes against the release asset `SHA256SUMS.txt`.

Choose **New motor design → Browse examples → Industrial servo**. The first candidate uses 18 slots and 16 poles at 3.183 N·m and 400 Hz. Export a project backup before importing another design. See the [English quick start](docs/quick-start.md#english) and the [illustrated Chinese user guide](docs/user-guide.md).

## Materials

The public catalogue contains 40 [experimental records](docs/experiments.md), 53 estimates and 17 [Modelica 4.0.0 records](third-party/modelica-notices.txt) under their respective licenses. Select **Open standards → Modelica** to inspect five electrical steel fits, five static hysteresis loops and seven generic magnet examples. Only the single-valued fits and complete magnet parameters can form a PM pair.

In **Research data**, filter by source to browse measured B–H loops and loss data. The UFSC collection has 27 directional and stress conditions. Only verified specific-loss maps can be loaded in the PM loss editor. They cover 50 to 100 Hz within the measured flux range. Retain the attribution notices when sharing CC BY 4.0 data. Dynamic loops and amplitude loci are for reference.

**Chinese grades** lists 38 references across four suppliers. Look up sources, prepare a permission request or search local records. These references have no solver parameters and are excluded from the public material count.

Use **Private • local** for authorised Motor-CAD .mdb and Maxwell .amat text records. Preview, select, search, rename, remove and run independent PM trials without changing project files or public packages. See [local storage and format limits](docs/private-materials.md) and [further open datasets](docs/open-material-sources.md).

Browse the Material library tab or open the material editor in a PM design. Start with **N42SH + 35W270**. Review the pair before enabling matching losses and recalculating. Ten W-class steels, three hypothetical thin strips and 40 magnet options come with the [open model and exchange files](docs/material-library.md). The AC field solver also supports the 13 steel curves.

These are engineering estimates. Higher-frequency losses above 400 Hz are for sensitivity studies only. Confirm actual behavior using measurements. Run `node workbench/material-pack.cjs --build` to reproduce the library. The Windows package includes the same Materials folder.

![Compare two estimates at 400 Hz](docs/images/steel-comparison.png)

## Run from source

Use Node.js 24. No npm dependencies are needed for the web build or calculation tests.

```sh
node workbench/build.cjs
node workbench/release/examples.cjs
node tools/verify.cjs
node tools/test.cjs smoke
```

Open `Motor Master v1.1.0-beta.7/beta/Motor Master.html` in Edge or Chrome. Choose **New motor design → Browse examples**. Compare a candidate, go back to inputs, save a project and export a JSON backup. Importing replaces the current draft. The adjacent folders contain seven sample projects, SVG drawings and reports. See [testing](docs/testing.md) for the complete suite.

The public beta excludes private samples, catalog fits and vendor material tables. It retains the design workflows, winding tools, calculator, local project storage and selected field calculations. The AC solver uses a Modelica M350-50A fit, so results may differ from the original local build. Advanced IPM loss maps depending on excluded manufacturer data are unavailable. Check all estimates against the actual material, application, measurements and relevant operating limits.

## License and corresponding source

Motor Master's own code is licensed under the GNU General Public License, version 3 only (`GPL-3.0-only`). You may use, modify and redistribute the code under the terms of the [LICENSE](LICENSE) at the repository root. The software is provided without any warranty to the extent permitted by applicable law. The application includes four SVG marks and their ICO variants. See [NOTICE.md](NOTICE.md) for information about the icons, third-party materials and acknowledgments.

The [Windows packaging script](tools/package-windows.ps1) creates `Motor-Master-1.1.0-beta.7-Windows-x64.zip` locally. It includes `LICENSE`, `NOTICE.md` and the complete corresponding source at `Source/Motor-Master-1.1.0-beta.7-source.zip`. Keep the source archive and notices with the package when sharing it. If you distribute a modified build, document the changes and dates and provide its complete corresponding source and build scripts under the license.

## Feedback

Please test PMSM and BLDC operating points, winding layouts and project import and export. Include the version, reproduction steps, synthetic inputs with units, and expected and observed results. See [CONTRIBUTING.md](CONTRIBUTING.md) for details. Report security and privacy concerns privately as described in [SECURITY.md](SECURITY.md).
