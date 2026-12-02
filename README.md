# GEO 看板 Skill

现行入口为 [geo-sampling](skill/geo-sampling/SKILL.md)。执行前固定仓库commit并核对完整公共文件，不只更新提示词。

- 指标：[八项定义](skill/geo-sampling/references/metric-definitions.md)；计算使用同一metric-policy和overview-data。
- 界面：[现行五入口](skill/geo-sampling/references/dashboard-design.md)及assets/current。保留私有核查、用户逐版本排除、原文与历史。
- 验收：[具体标准](skill/geo-sampling/references/acceptance.md)，未知、通过与未执行分开记录。

```sh
python3 geo_run.py --current --plan <Agent私有执行计划.json> --workdir <Agent私有目录>
node skill/geo-sampling/scripts/build-dashboard.cjs <私有目录/看板.html> <私有题库.json>
node skill/geo-sampling/scripts/audit-bundle.cjs <私有批次.json> <私有目录/验收.json>
node skill/geo-sampling/scripts/test-current.cjs
```

编译产物不包含回答原文或凭据，题库来自指定私有输入，要求既有已鉴权宿主提供geoPlatform；题库在宿主注入。没有后台、当前批次或权限证据时，不交付假在线链接或旧口径替代物。资源编译不是网站部署。本轮不另建网站、不扩权、不恢复取数调度。

根目录旧Python报表、原assets/dashboard.html及SQLite/附件发布代码保留用于历史回查，不是现行正式入口。旧CLI需显式历史诊断标志，不能据此跳过现行验收。凭据、原文、题库、私有排除清单及真实产物不得进入公开仓库。

完整原文Excel包括已取得的错误、拒答、未知及用户排除记录，并保留状态；报错拒答Excel不是所有疑点的集合，题号待关联、负面评价、长度变化和未核实的内容问题不能直接放进去。报错拒答记录须是完整原文文件的同ID/版本子集；长原文分段并回读校验。没有完成拒答上下文检查时写未执行，不能把空表当全部正常。

两份Excel运行：`node skill/geo-sampling/scripts/export-records.cjs <私有批次.json> <新私有目录> <授权国家列表> [私有报错拒答核查.json]`；导出后自动逐字段回读，包括长原文分段。

Agent默认自己读取Answerbit已有回答后连续分析交付，不要求使用者提供SQLite或手动导入。现有历史与审核状态自动恢复，不能从源接口猜测。完整新版看板外观和功能保留；只移除用户指定的校验通过率。
