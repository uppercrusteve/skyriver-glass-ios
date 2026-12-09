import UIKit
import WebKit

/// Thin WKWebView shell around the bundled 天河助手 web app.
/// Network calls from the page are routed through URLSession because the
/// platform API sends no CORS headers (Android relied on
/// allowUniversalAccessFromFileURLs; WKWebView has no equivalent).
final class WebViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {

    private let background = UIColor(red: 0.043, green: 0.075, blue: 0.141, alpha: 1)
    private var webView: WKWebView!
    private lazy var session: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 30
        cfg.timeoutIntervalForResource = 45
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: cfg)
    }()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = background

        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = [.audio, .video]

        let controller = WKUserContentController()
        controller.add(self, name: "apiFetch")
        controller.addUserScript(WKUserScript(
            source: Self.fetchBridgeJS,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        config.userContentController = controller

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = background
        webView.scrollView.backgroundColor = background
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        self.webView = webView

        loadBundledApp()
    }

    deinit {
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "apiFetch")
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    private func loadBundledApp() {
        guard let dir = Bundle.main.url(forResource: "Web", withExtension: nil) else { return }
        webView.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
    }

    // MARK: - Native fetch bridge

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.name == "apiFetch",
              let body = message.body as? [String: Any],
              let id = body["id"] as? String,
              let urlString = body["url"] as? String,
              let url = URL(string: urlString),
              url.scheme == "https",
              let host = url.host?.lowercased(),
              host == "skyriver.icu" || host == "skyriver.top" || host.hasSuffix(".skyriver.top")
        else { return }

        var request = URLRequest(url: url)
        request.httpMethod = (body["method"] as? String) ?? "GET"
        if let headers = body["headers"] as? [String: Any] {
            for (key, value) in headers {
                request.setValue(String(describing: value), forHTTPHeaderField: key)
            }
        }
        if let payload = body["body"] as? String {
            request.httpBody = payload.data(using: .utf8)
        }

        session.dataTask(with: request) { [weak self] data, response, error in
            guard let self = self else { return }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            DispatchQueue.main.async {
                self.resolve(id: id, status: status, body: text, error: error?.localizedDescription)
            }
        }.resume()
    }

    private func resolve(id: String, status: Int, body: String, error: String?) {
        let args: [Any] = [id, status, body, error ?? NSNull()]
        guard let data = try? JSONSerialization.data(withJSONObject: args),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.__apiFetchDone.apply(null, \(json));")
    }

    // MARK: - Injected JS

    private static let fetchBridgeJS = #"""
    (function () {
      if (!window.webkit || !window.webkit.messageHandlers || !window.webkit.messageHandlers.apiFetch) return;
      var pending = {};
      var nativeFetch = window.webkit.messageHandlers.apiFetch;

      function isApiHost(host) {
        if (!host) return false;
        host = String(host).toLowerCase();
        return host === 'skyriver.icu' || host === 'skyriver.top' || /(^|\.)skyriver\.top$/.test(host);
      }

      window.__apiFetchDone = function (id, status, body, err) {
        var p = pending[id];
        if (!p) return;
        delete pending[id];
        if (err) { p.reject(new Error(err)); return; }
        p.resolve(new Response(body || '', {
          status: status || 0,
          headers: { 'Content-Type': 'application/json' }
        }));
      };

      var originalFetch = window.fetch ? window.fetch.bind(window) : null;

      window.fetch = function (input, init) {
        var url = null;
        if (typeof input === 'string') url = input;
        else if (input && input.url) url = input.url;

        var parsed = null;
        try { parsed = new URL(url, location.href); } catch (e) {}
        if (!parsed || parsed.protocol !== 'https:' || !isApiHost(parsed.hostname)) {
          return originalFetch ? originalFetch(input, init) : Promise.reject(new Error('fetch unavailable'));
        }

        init = init || {};
        var method = String(init.method || (input && input.method) || 'GET').toUpperCase();
        var headers = {};
        try {
          if (init.headers) {
            if (typeof init.headers.forEach === 'function') {
              init.headers.forEach(function (value, key) { headers[key] = value; });
            } else {
              Object.keys(init.headers).forEach(function (key) { headers[key] = init.headers[key]; });
            }
          }
        } catch (e) {}
        var bodyText = (init.body != null) ? String(init.body) : null;
        var id = 'r' + Date.now() + Math.random().toString(36).slice(2);

        return new Promise(function (resolve, reject) {
          pending[id] = { resolve: resolve, reject: reject };
          try {
            nativeFetch.postMessage({ id: id, url: parsed.href, method: method, headers: headers, body: bodyText });
          } catch (e) {
            delete pending[id];
            reject(e);
          }
        });
      };
    })();
    """#
}
