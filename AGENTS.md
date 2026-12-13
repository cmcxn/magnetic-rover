# Project release preferences

The user uses “发布” as shorthand for this project's release workflow:

1. Preserve unrelated local changes (including `.codegraph/` and `submission/`).
2. Run relevant tests and builds; resolve failures before releasing.
3. Increment the WeChat patch version from the latest successful upload in
   `minigame/RELEASES.md`, keeping `minigame/release.json` and upload version aligned.
4. Commit the requested changes, integrate into `main` if necessary, and push
   `main` to origin. This workflow is authorized by the user's “发布” request.
5. Build and upload the WeChat mini-game using the configured project and AppID.
6. Record the successful upload, package sizes, version and next version in
   `minigame/RELEASES.md`, then commit and push the record.
7. If authenticated official review/release controls are available, continue the
   requested formal release. Otherwise state exactly what remains in the WeChat
   backend. Uploading a development version is not formal publication.

Do not describe a version as live unless formal publication is verified. Do not
infer authorization to redeploy a separate remote Skynet server from a client
release alone; report when server changes require a coordinated deployment.

## 微信云托管 mr 的自动部署

本项目约定「推送代码触发服务器自动部署」指微信云托管 `prod/mr`（环境 ID
`prod-d9ghudrmh2b8bfd7c`）。把提交推送到 GitHub 仓库 `cmcxn/magnetic-rover`
的 `main` 后，微信云托管自带的流水线会拉取代码，按仓库根目录的 Dockerfile
构建并发布。常规发布只需推送并跟踪该流水线，无需另行上传镜像或启动 GitHub Actions。

用户要求验证部署时，核对本次提交对应的 mr 版本、构建结果和流量比例。
完整发布以新版本状态正常、承接 100% 流量为准。详见 [部署与运维](DEPLOYMENT.md)。
