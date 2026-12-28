import SwiftUI
import WebKit

@main struct EncoreApp: App {
    var body: some Scene {
        WindowGroup { ScheduleView().preferredColorScheme(.dark).background(Color.black) }
    }
}
struct ScheduleView: UIViewRepresentable {
    final class Navigation: NSObject, WKNavigationDelegate {
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.cancel);return }
            if url.scheme == "https" {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
            } else { decisionHandler(url.isFileURL ? .allow : .cancel) }
        }
    }
    func makeCoordinator() -> Navigation { Navigation() }
    func makeUIView(context: Context) -> WKWebView {
        let web = WKWebView()
        web.navigationDelegate = context.coordinator
        let url = Bundle.main.url(forResource:"index", withExtension:"html", subdirectory:"web")!
        web.loadFileURL(url, allowingReadAccessTo:url.deletingLastPathComponent())
        return web
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
