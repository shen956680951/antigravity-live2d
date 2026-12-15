// electron-builder afterPack 钩子：给 macOS 应用做完整的由内到外 ad-hoc 签名
// ————————————————————————————————————————————————————————————
// 根本原因说明：
//   当 mac.identity 设为 null 时，electron-builder 会完全跳过签名。
//   然而预编译的 Electron 主程序自带 linker-signed 标记，在打包重命名、修改 Info.plist 并注入资源后，
//   原有的签名哈希与 Bundle 内容不匹配（codesign 校验报错 "code has no resources but signature indicates they must be present"）。
//   用户从 GitHub 下载 DMG 后，系统附加 com.apple.quarantine 隔离属性，macOS Gatekeeper 与 Apple Silicon 内核
//   一旦检测到签名失效或未签名，就会直接弹窗「“Antigravity 鲸鱼娘桌宠”已损坏，无法打开。您应该将它移到废纸篓」。
//   解决方案：在 afterPack 阶段清理扩展属性，并按照「动态库/内部可执行程序 -> Helper.app / Framework -> 主 .app」
//   由深到浅逐层执行完整的 ad-hoc 签名（codesign --force --sign -），最后通过 strict deep 校验。

const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

function isMachOBinary(filePath) {
  try {
    const stat = fs.statSync(filePath)
    if (!stat.isFile() || stat.size < 4) return false
    const fd = fs.openSync(filePath, 'r')
    const buf = Buffer.alloc(4)
    fs.readSync(fd, buf, 0, 4, 0)
    fs.closeSync(fd)
    const magic = buf.readUInt32BE(0)
    // Mach-O 32/64 (BE/LE) 与 Universal Fat Binary 魔数
    return (
      magic === 0xfeedface ||
      magic === 0xcefaedfe ||
      magic === 0xfeedfacf ||
      magic === 0xcffaedfe ||
      magic === 0xcafebabe ||
      magic === 0xbebafeca
    )
  } catch (_) {
    return false
  }
}

function sign(target) {
  execFileSync('codesign', ['--force', '--sign', '-', '--timestamp=none', target], { stdio: 'inherit' })
}

/**
 * 递归收集需要签名的内部二进制与嵌套 Bundle（深层优先 / 后序遍历）
 * 注意：遇到 .framework 或 .app 时先递归签它内部的独立二进制（如 Helpers/chrome_crashpad_handler、Resources/ShipIt、Libraries/*.dylib），
 * 但跳过该 Bundle 自己的主可执行文件（交由签整个 .framework / .app Bundle 时统一封签）。
 */
function collectNestedTargets(dir, out, bundleMainExe = null) {
  let entries = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch (_) {
    return
  }

  for (const e of entries) {
    const fullPath = path.join(dir, e.name)
    if (e.isSymbolicLink()) continue

    if (e.isDirectory()) {
      if (e.name.endsWith('.app')) {
        const baseName = e.name.slice(0, -4)
        const mainExe = path.join(fullPath, 'Contents', 'MacOS', baseName)
        collectNestedTargets(fullPath, out, mainExe)
        out.push(fullPath)
      } else if (e.name.endsWith('.framework')) {
        const baseName = e.name.slice(0, -10)
        const mainExeA = path.join(fullPath, 'Versions', 'A', baseName)
        collectNestedTargets(fullPath, out, mainExeA)
        out.push(fullPath)
      } else {
        collectNestedTargets(fullPath, out, bundleMainExe)
      }
    } else if (e.isFile()) {
      if (bundleMainExe && fullPath === bundleMainExe) continue
      if (e.name.endsWith('.dylib') || e.name.endsWith('.node') || isMachOBinary(fullPath)) {
        out.push(fullPath)
      }
    }
  }
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return

  const appName = context.packager.appInfo.productFilename + '.app'
  const appPath = path.join(context.appOutDir, appName)
  if (!fs.existsSync(appPath)) {
    throw new Error('[after-pack] 找不到应用包: ' + appPath)
  }

  console.log('  • [after-pack] 正在对 macOS 应用执行完整由内到外 ad-hoc 签名:', appPath)

  // 1. 清除所有 Finder 扩展属性，避免 codesign 报 resource fork / detritus 错误
  try {
    execFileSync('xattr', ['-cr', appPath])
  } catch (_) {}

  // 2. 确保 DMG 内的辅助脚本具备可执行权限
  const helperScript = path.resolve(__dirname, '..', 'build', '打不开请双击我.command')
  if (fs.existsSync(helperScript)) {
    try {
      fs.chmodSync(helperScript, 0o755)
    } catch (_) {}
  }

  // 3. 收集并由内向外依次签名所有嵌套动态库、辅助可执行文件、Framework 与 Helper App
  const mainAppExe = path.join(appPath, 'Contents', 'MacOS', context.packager.appInfo.productFilename)
  const targets = []
  collectNestedTargets(path.join(appPath, 'Contents'), targets, mainAppExe)

  for (const t of targets) {
    sign(t)
  }

  // 4. 最后签名顶层 .app Bundle（将 Info.plist 与所有 Sealed Resources 绑定封签）
  sign(appPath)

  // 5. 严格校验签名完整性
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], { stdio: 'inherit' })
  console.log('  • [after-pack] macOS ad-hoc 签名与完整性校验全部通过！')
}
