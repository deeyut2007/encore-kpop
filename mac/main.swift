import Cocoa
import WebKit
final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var window: NSWindow!
    var web: WKWebView!
    let server = Process()
    let origin = URL(string:"http://127.0.0.1:17625/")!
    func applicationDidFinishLaunching(_ notification: Notification) {
        let root = FileManager.default.urls(for: .applicationSupportDirectory, in:.userDomainMask)[0].appendingPathComponent("EncoreSchedule")
        server.executableURL = Bundle.main.executableURL!.deletingLastPathComponent().appendingPathComponent("encore-server")
        server.arguments = ["-data", root.path, "-listen", "127.0.0.1:17625"]
        do {try server.run()} catch { NSAlert(error:error).runModal(); NSApp.terminate(nil);return }
        window = NSWindow(contentRect:NSRect(x:0,y:0,width:1240,height:820),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.title="Encore  ·  K-pop 官方行程"
        window.appearance = NSAppearance(named:.darkAqua)
        window.minSize = NSSize(width:440,height:560)
        web = WKWebView(frame:window.contentView!.bounds)
        web.navigationDelegate = self
        window.contentView = web
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        let menu=NSMenu(),app=NSMenu(),ed=NSMenu()
        let first=NSMenuItem();menu.addItem(first);first.submenu=app
        app.addItem(withTitle:"退出 Encore",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let item=NSMenuItem();item.title="编辑";menu.addItem(item);item.submenu=ed
        for (name,cmd,k) in [("剪切","cut:","x"),("拷贝","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")]{
            ed.addItem(withTitle:name,action:Selector(cmd),keyEquivalent:k)
        }
        NSApp.mainMenu=menu
        waitServer(40)
    }
    func waitServer(_ remaining:Int){
        URLSession.shared.dataTask(with:origin.appendingPathComponent("status")){ _,r,_ in
            DispatchQueue.main.async {
                if (r as? HTTPURLResponse)?.value(forHTTPHeaderField:"X-Encore")=="1" && self.server.isRunning {
                    self.web.load(URLRequest(url:self.origin))
                }else if remaining>0 && self.server.isRunning {
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.15){self.waitServer(remaining-1)}
                }else {
                    let a=NSAlert();a.messageText="本机同步服务启动失败，请检查 17625 端口或数据目录。";a.runModal();NSApp.terminate(nil)
                }
            }
        }.resume()
    }
    func webView(_ webView:WKWebView, decidePolicyFor a:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        guard let u=a.request.url else {decisionHandler(.cancel);return}
        if u.scheme=="https"{NSWorkspace.shared.open(u);decisionHandler(.cancel);return}
        decisionHandler(u.host==origin.host && u.port==origin.port ? .allow:.cancel)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ n:Notification){if server.isRunning{server.terminate()}}
}
let app=NSApplication.shared
let delegate=App()
app.setActivationPolicy(.regular)
app.delegate=delegate
app.run()
