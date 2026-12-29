"""ブラウザでの通し確認。playwright が必要: python3 tests/e2e.py [ブラウザのパス]"""
import functools, http.server, sys, tempfile, threading
from datetime import date, timedelta
from pathlib import Path
root = Path(__file__).parent.parent
sys.path.insert(0, str(root / ".python_packages"))
from playwright.sync_api import sync_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=str(root / "docs")))
threading.Thread(target=srv.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{srv.server_port}/"
out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(tempfile.mkdtemp())
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
errs, outside = [], []
def eq(a, b, m): assert a == b, f"{m}: {a!r} != {b!r}"
def page(b, **k):
    c = b.new_context(locale="ja-JP", accept_downloads=True, **k); g = c.new_page()
    g.on("pageerror", lambda e: errs.append(str(e))); g.on("console", lambda m: m.type == "error" and errs.append(m.text))
    c.on("request", lambda r: r.url.startswith((U, "blob:", "data:")) or outside.append(r.url)); return c, g
def add(g, d, km, l, y, full=True):
    g.click("[data-new]"); g.fill("#f-date", d); g.fill("#f-km", str(km)); g.fill("#f-litres", str(l)); g.fill("#f-yen", str(y))
    if not full: g.uncheck("#f-full")
    g.click("[data-ok]"); g.wait_for_selector("#sheet", state="hidden")
def go(g, v): g.click(f'#nav a[href="#{v}"]'); g.wait_for_timeout(80)
def export(g):
    go(g, "settings")
    with g.expect_download() as d: g.click("section [data-export]")
    g.wait_for_timeout(100); return d.value.path()
def load(g, f):
    go(g, "settings"); g.set_input_files("#file", {"name": "a.json", "mimeType": "application/json", "buffer": Path(f).read_bytes()}); g.wait_for_timeout(150)
day = lambda n: (date.today() - timedelta(days=n)).isoformat()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    c, g = page(b, viewport={"width": 1280, "height": 860}); g.goto(U); g.wait_for_selector(".empty")
    # 名前の変更（記号もそのまま表示される）
    go(g, "settings"); g.click('[data-vedit="v-car"]'); g.fill("#f-name", "<b>愛車</b>&"); g.click("[data-ok]"); g.wait_for_timeout(100)
    assert "<b>愛車</b>&" in g.inner_text("#main")
    g.click('[data-vedit="v-bike"]'); g.fill("#f-name", "<b>愛車</b>&"); g.click("[data-ok]"); assert "同じ名前" in g.inner_text("#pre")
    g.fill("#f-name", "通勤バイク"); g.click("[data-ok]"); g.wait_for_timeout(100); go(g, "home")
    for i in range(14): add(g, day(300 - i * 21), 10000 + i * 480 + (i % 4) * 25, 30 + (i % 3), 5000 + i * 20)
    eq(g.locator("svg .dot").count(), 13, "点の数"); g.screenshot(path=out / "pc-home.png")
    # バイクは別に集計される
    g.click('[data-vehicle="v-bike"]'); g.wait_for_selector(".empty")
    add(g, day(40), 5000, 10, 1700); add(g, day(20), 5200, 4, 700, False); add(g, day(10), 5500, 6, 1000)
    eq(g.inner_text(".big"), "50.0km/L", "少量給油の合算")
    g.reload(); g.wait_for_selector(".big"); eq(g.inner_text(".big"), "50.0km/L", "再読み込み後")
    # 追加・削除・元に戻す
    go(g, "settings"); g.click("[data-vnew]"); g.fill("#f-name", "代車"); g.click("[data-ok]"); g.wait_for_timeout(100); eq(g.locator("[data-vedit]").count(), 3, "台数")
    g.locator("[data-vedit]").nth(2).click(); g.click("[data-vdel]"); g.click("[data-ok]"); g.wait_for_timeout(100); eq(g.locator("[data-vedit]").count(), 2, "削除後")
    go(g, "history"); g.click('[data-vehicle="v-bike"]'); g.wait_for_timeout(80); g.locator("[data-edit]").first.click(); g.screenshot(path=out / "pc-form.png"); g.click("[data-del]"); g.wait_for_timeout(100); eq(g.locator("[data-edit]").count(), 2, "記録の削除")
    g.click("#toast button"); g.wait_for_timeout(150); eq(g.locator("[data-edit]").count(), 3, "元に戻す")
    go(g, "analysis"); g.click('[data-vehicle="v-car"]'); g.wait_for_timeout(80); g.screenshot(path=out / "pc-analysis.png", full_page=True); go(g, "settings"); g.screenshot(path=out / "pc-settings.png")
    # スマートフォンへ渡し、両方で直して統合する
    f1 = export(g); c2, m = page(b, viewport={"width": 390, "height": 844}, user_agent=IPHONE, has_touch=True); m.goto(U); m.wait_for_selector(".empty"); load(m, f1); m.click("[data-ok]"); m.wait_for_timeout(200)
    assert "通勤バイク" in m.inner_text("#main"); load(m, f1); assert "新しい内容はありません" in m.inner_text("#toast")
    go(m, "home"); m.click('[data-vehicle="v-bike"]'); m.wait_for_timeout(80); eq(m.inner_text(".big"), "50.0km/L", "渡した後")
    add(m, day(2), 5700, 5, 850); eq(m.inner_text(".big"), "40.0km/L", "スマホで追加"); g.click('#nav a[href="#home"]'); add(g, day(1), 18000, 31, 5300)
    f2, f3 = export(m), export(g); load(g, f2); g.click("[data-ok]"); g.wait_for_timeout(150); load(m, f3); m.click("[data-ok]"); m.wait_for_timeout(150)
    counts = lambda q: [x for x in q.locator("[data-vedit] .s").all_inner_texts()]
    eq(counts(g), counts(m), "統合後の件数"); eq(counts(g), ["車・給油15件", "バイク・給油4件"], "件数")
    for v in ["home", "history", "analysis", "settings"]:
        go(m, v); m.screenshot(path=out / f"sp-{v}.png", full_page=v == "analysis"); eq(m.evaluate("document.documentElement.scrollWidth-innerWidth"), 0, "横はみ出し")
    m.set_viewport_size({"width": 340, "height": 700}); eq(m.evaluate("document.documentElement.scrollWidth-innerWidth"), 0, "340pxでの横はみ出し"); m.set_viewport_size({"width": 390, "height": 844})
    m.click("[data-new]"); m.fill("#f-km", "5650"); m.fill("#f-litres", "５"); m.fill("#f-unit", "170"); assert "大きい値" in m.inner_text("#pre"); m.click("[data-ok]"); assert m.is_visible("#sheet"); m.fill("#f-km", "5900"); m.screenshot(path=out / "sp-form.png"); m.click("[data-close]")
    # ブラウザの設定（CSP）が、外部への通信を実際に止める
    x = b.new_page(); x.goto(U)
    eq(x.evaluate("fetch('https://example.invalid/').then(()=>'通った',()=>new Promise(r=>setTimeout(()=>r(window.v),100)))") if x.evaluate("addEventListener('securitypolicyviolation',e=>{window.v=e.effectiveDirective})") is None else None, "connect-src", "CSP"); x.close()
    # 壊れたファイルは断る
    bad = out / "bad.json"; bad.write_text("{}"); load(m, bad); assert "このアプリで" in m.inner_text("#toast")
    # 通信なしで開く。ほかのアプリに画面の保存分を消されても入れ直す
    g.evaluate("navigator.serviceWorker.ready"); c.set_offline(True); g.goto(U); g.wait_for_selector(".big"); c.set_offline(False)
    g.evaluate("caches.keys().then(k=>Promise.all(k.map(x=>caches.delete(x))))"); g.goto(U); g.wait_for_timeout(600); srv.shutdown(); srv.server_close(); c.set_offline(True); g.goto(U); g.wait_for_selector(".big")
    b.close()
eq(outside, [], "外部通信"); eq([e for e in errs if "ERR_INTERNET" not in e and "このアプリで" not in e], [], "エラー"); print("ok", out)
