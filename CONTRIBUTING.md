# 反馈与贡献指南

Motor Master 1.1.0-beta.7 是首个公开测试版。欢迎反馈可复现的问题，尤其关注 PMSM 和 BLDC 参数带入、绕组设计、方案对比和旧项目兼容性。请在仓库的 Issues 中选择问题模板。

## 报告问题

1. 先在七个内置示例之一复现，记录版本、机型、输入值和单位。若为计算问题，注明预期值、参考基准、容差和具体工作点。
2. 尽量缩减到一次修改即可复现。界面问题请附语言、浏览器或 WebView2 版本、缩放比例和截图。
3. 使用合成或脱敏数据。不要随反馈附上未经授权的图纸、项目、材料文件或第三方测量表。

发现安全或隐私问题时，请参阅 [SECURITY.md](SECURITY.md)。

## 准备修改

Motor Master 自有代码采用 [GPL-3.0-only](LICENSE)。请确保你有权按这份许可提供所提交的代码。涉及资料、图标或第三方组件时，标明来源和使用范围，保留 [NOTICE.md](NOTICE.md) 中的相关声明。

请说明修改目的和影响，按[测试流程](docs/testing.md)运行相关用例，记录通过情况和未覆盖范围。改变公式、默认材料、约束、单位或项目格式时，在[版本记录](CHANGELOG.md)中写明影响，并补充可独立运行的回归样例。只提交源码、必要资源和测试，排除构建产物、私有数据和缓存。

## Feedback and contributions

Use the appropriate issue template for non-sensitive feedback. Give the version, motor type, smallest reproducible set of synthetic inputs, units, steps and expected and actual results. Include the operating point, reference and tolerance for calculation discrepancies. Use [private reporting](SECURITY.md) for security or privacy concerns.

Ensure you can contribute your code under [GPL-3.0-only](LICENSE). Identify the sources of any new materials and retain relevant [notices](NOTICE.md). Explain the effect on calculations and saved projects, add a regression case and report which [tests](docs/testing.md) you ran.
