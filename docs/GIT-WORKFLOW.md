# Git 与仓库管理

## 1. 作者与署名

- 所有提交以项目所有者 `miaoluoxue` 的名义提交。
- 不使用 AI 头像、AI 共同作者、`Co-Authored-By` 或任何生成器署名。
- 本地身份只写在 `.git/config`，不写入仓库文件：
  - `user.name = miaoluoxue`
  - `user.email = miaoluoxue@users.noreply.github.com`
- 如需换成真实姓名或其它邮箱，由项目所有者本地修改；不要提交个人邮箱。

## 2. 远程

- `origin` 指向项目所有者自己的 GitHub 仓库。
- 推送使用项目所有者授权的 GitHub CLI、Git Credential Manager 或临时 AskPass 凭据；令牌、密码、cookie 不进入仓库、remote URL、命令行、日志、截图或提交信息。
- 只有在项目所有者明确要求时，协作工具才执行推送；推送前核对目标远程/分支、凭据权限与远端提交关系。

## 3. 分支与提交

- `main` 保持可启动；实验性玩法在 `feat/<name>` 分支。
- 一个提交只做一件事：文档、世界切片、猫娘系统、建造、经济分开提交。
- 提交信息说明“改了什么/为什么”，不写 `update`、`fix`。
- 提交前跑：语法检查、JSON 校验、启动验收、私有路径扫描、素材清单检查。
- 不提交 `node_modules/`、`dist/`、存档、截图、临时脚本、令牌文件。

## 4. 目录边界

- 仓库只放源码、文档、配置、正式测试、运行时资产。
- 参考项目、素材源、一次性测试、录屏放外层工作区，不提交。
- `assets/manifest.json` 与 `CREDITS.md` 随素材一起提交。

## 5. 推送前检查

```text
git status --short
git diff --check
git log -1 --format="%an <%ae>"
git grep -nE "token|password|secret|access_key"
```

- 另外搜索盘符路径、用户主目录、参考项目本机路径与用户名。
- 确认作者是项目所有者。
- 确认没有令牌/私钥/本机路径。
- 确认远程没有需要先合并的提交。
- 被 GitHub 拒绝时先检查令牌权限：需要目标仓库的 `Contents: Read and write`；只读令牌不能推送。
