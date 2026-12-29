"""ブラウザでの通し確認。playwright が必要: python3 tests/e2e.py [ブラウザのパス]"""
import functools, http.server, sys, tempfile, threading, time
from datetime import date, timedelta
from pathlib import Path
root = Path(__file__).parent.parent
sys.path.insert(0, str(root / ".python_packages"))
from playwright.sync_api import sync_playwright
PAGE, SW = {"add": ""}, (root / "docs/sw.js").read_text()
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split("?")[0] not in ("/", "/index.html"): return super().do_GET()
        body = ((root / "docs/index.html").read_text() .replace("</body>", PAGE["add"] + "</body>")).encode()
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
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
def until(fn):
    for _ in range(80):
        try:
            if fn(): return
        except Exception as e:
            if "context was destroyed" not in str(e): raise
        time.sleep(0.1)
    raise AssertionError("待っても変わりません")
def car(g, v): g.click('[data-cars]'); g.click(f'#sheet [data-vehicle="{v}"]'); g.wait_for_selector('#sheet', state='hidden')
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
    car(g, 'v-bike'); g.wait_for_selector(".empty")
    add(g, day(40), 5000, 10, 1700); add(g, day(20), 5200, 4, 700, False); add(g, day(10), 5500, 6, 1000)
    eq(g.inner_text(".big"), "50.0km/L", "少量給油の合算"); t = g.inner_text("#main"); assert "6.00 L・1,000円（166.7円/L）" in t and "500 km" in t and "10.00 L" in t, t
    g.reload(); g.wait_for_selector(".big"); eq(g.inner_text(".big"), "50.0km/L", "再読み込み後")
    # 矢印で前後の乗り物へ。入力画面で選び直した乗り物に保存される
    g.click('[data-step="1"]'); g.wait_for_timeout(80); assert "愛車" in g.inner_text(".top"); g.click('[data-step="-1"]'); g.wait_for_timeout(80); assert "通勤バイク" in g.inner_text(".top")
    g.click("[data-new]"); g.fill("#f-km", "99999"); g.select_option("#f-vehicleId", "v-car"); eq(g.input_value("#f-km"), "99999", "選び直しても入力は残る"); assert "15," in g.get_attribute("#f-km", "placeholder") or "16," in g.get_attribute("#f-km", "placeholder"), "前回の距離"; g.click("[data-close]"); g.wait_for_timeout(100)
    # 選んだ乗り物は、どの画面でも、開き直しても、そのまま
    title = lambda: g.inner_text(".top h1")
    def same(name):
        for v in ["history", "analysis", "home"]: go(g, v); assert name in title(), (v, title())
        g.click("[data-new]"); assert name in g.inner_text("#f-vehicleId option:checked"), "入力画面"; g.click("[data-close]")
        g.reload(); g.wait_for_selector(".top"); assert name in title(), "開き直し"
        n = c.new_page(); n.goto(U + "#analysis"); n.wait_for_selector(".top"); assert name in n.inner_text(".top h1"), "別の画面で開く"; n.close()
    assert "愛車" in title(), "入力画面での切り替え"; same("愛車"); go(g, "analysis"); g.click('[data-step="1"]'); g.wait_for_timeout(80); same("通勤バイク")
    g.click("[data-cars]"); g.screenshot(path=out / "pc-cars.png"); g.click("[data-close]")
    # 追加・削除・元に戻す
    go(g, "settings"); g.click("[data-vnew]"); g.fill("#f-name", "代車"); g.click("[data-ok]"); g.wait_for_timeout(100); eq(g.locator("[data-vedit]").count(), 3, "台数")
    g.locator("[data-vedit]").nth(2).click(); g.click("[data-vdel]"); g.click("[data-ok]"); g.wait_for_timeout(100); eq(g.locator("[data-vedit]").count(), 2, "削除後")
    go(g, "history"); car(g, 'v-bike'); g.wait_for_timeout(80); g.locator("[data-edit]").first.click(); g.screenshot(path=out / "pc-form.png"); g.click("[data-del]"); g.wait_for_timeout(100); eq(g.locator("[data-edit]").count(), 2, "記録の削除")
    g.click("#toast button"); g.wait_for_timeout(150); eq(g.locator("[data-edit]").count(), 3, "元に戻す")
    go(g, "analysis"); car(g, 'v-car'); g.wait_for_timeout(80); assert "6,265 km" in g.inner_text(".tiles") and "1か月あたり平均" in g.inner_text("#main"), g.inner_text(".tiles"); g.click('[data-dist="year"]'); g.wait_for_timeout(60); assert g.locator("#c4 .col").count() >= 1; g.click('[data-dist="month"]'); g.wait_for_timeout(60); g.screenshot(path=out / "pc-analysis.png", full_page=True); go(g, "settings"); g.screenshot(path=out / "pc-settings.png")
    # スマートフォンへ渡し、両方で直して統合する
    f1 = export(g); c2, m = page(b, viewport={"width": 390, "height": 844}, user_agent=IPHONE, has_touch=True); m.goto(U); m.wait_for_selector(".empty"); load(m, f1); m.click("[data-ok]"); m.wait_for_timeout(200)
    assert "通勤バイク" in m.inner_text("#main"); load(m, f1); assert "17件" in m.inner_text("#sheet"); m.click("[data-close]")
    go(m, "home"); car(m, 'v-bike'); m.wait_for_timeout(80); eq(m.inner_text(".big"), "50.0km/L", "渡した後")
    add(m, day(2), 5700, 5, 850); eq(m.inner_text(".big"), "40.0km/L", "スマホで追加"); g.click('#nav a[href="#home"]'); add(g, day(1), 18000, 31, 5300)
    f2, f3 = export(m), export(g); load(g, f2); g.click("[data-ok]"); g.wait_for_timeout(150); load(m, f3); m.click("[data-ok]"); m.wait_for_timeout(150)
    counts = lambda q: [x for x in q.locator("[data-vedit] .s").all_inner_texts()]
    eq(counts(g), counts(m), "統合後の件数"); eq(counts(g), ["車・給油15件", "バイク・給油4件"], "件数")
    for v in ["home", "history", "analysis", "settings"]:
        go(m, v); m.screenshot(path=out / f"sp-{v}.png", full_page=v == "analysis"); eq(m.evaluate("document.documentElement.scrollWidth-innerWidth"), 0, "横はみ出し")
    m.set_viewport_size({"width": 340, "height": 700}); eq(m.evaluate("document.documentElement.scrollWidth-innerWidth"), 0, "340pxでの横はみ出し"); m.set_viewport_size({"width": 390, "height": 844})
    go(m, "home"); m.click("[data-cars]"); m.screenshot(path=out / "sp-cars.png"); m.click("[data-close]")
    m.click("[data-new]"); m.fill("#f-km", "5650"); m.fill("#f-litres", "５"); m.fill("#f-unit", "170"); assert "大きい値" in m.inner_text("#pre"); m.click("[data-ok]"); assert m.is_visible("#sheet"); m.fill("#f-km", "5900"); m.screenshot(path=out / "sp-form.png"); m.click("[data-close]")
    # 消した記録は、控えのファイルから戻せる
    go(m, "history"); m.locator("[data-edit]").first.click(); m.click("[data-del]"); m.wait_for_timeout(100); n = m.locator("[data-edit]").count(); load(m, f2); assert "消した記録を戻しますか" in m.inner_text("#sheet"); m.screenshot(path=out / "sp-restore.png"); m.click("[data-ok]"); m.wait_for_timeout(150); go(m, "history"); eq(m.locator("[data-edit]").count(), n + 1, "消した記録を戻す")
    # 片方で消した乗り物に、もう片方で記録を付けていたら、統合後も見える
    go(g, "settings"); g.click('[data-vedit="v-bike"]'); g.click("[data-vdel]"); g.click("[data-ok]"); g.wait_for_timeout(100); go(m, "home"); add(m, day(0), 5950, 5, 900); f4 = export(m); load(g, f4); g.click("[data-ok]"); g.wait_for_timeout(150); assert "通勤バイク" in g.inner_text("#main"), "消した乗り物の新しい記録"
    # 0件のときは、書き出す前に確かめる
    e = page(b); e[1].goto(U + "#settings"); e[1].click("section [data-export]"); assert "0件" in e[1].inner_text("#sheet"); e[0].close()
    # 記録を読み終える前に画面が切り替わっても、0件に見せない（家計簿で起きた不具合）
    s = c.new_page(); s.add_init_script("const o=indexedDB.open.bind(indexedDB);indexedDB.open=(...a)=>{const q=o(...a),w={};q.onsuccess=()=>setTimeout(()=>{w.result=q.result;w.onsuccess()},700);return w}")
    s.goto(U + "#home"); s.evaluate("location.hash='history';document.dispatchEvent(new Event('visibilitychange'));dispatchEvent(new Event('resize'))"); s.wait_for_timeout(200)
    assert "読み込んでいます" in s.inner_text("#main") and "まだありません" not in s.inner_text("#main"), "読み込み中の表示"
    s.wait_for_selector("[data-edit]"); car(s, 'v-car'); s.wait_for_timeout(100); eq(s.locator("[data-edit]").count(), 15, "読み込み後の件数"); s.close()
    # 閉じて起動し直しても、記録が残っている
    with tempfile.TemporaryDirectory() as d:
        for i in range(2):
            k = p.chromium.launch_persistent_context(d, executable_path=sys.argv[1] if len(sys.argv) > 1 else None); q = k.new_page(); q.goto(U); q.wait_for_selector("h1")
            if i == 0: add(q, day(3), 100, 10, 1700)
            eq(q.locator("[data-edit]").count(), 1, "再起動後"); q.wait_for_timeout(300); k.close()
    # 新しい版は、1回読み込み直すだけで届く。入力中は待ち、記録も入力も失わない
    z, y = page(b); y.goto(U); y.wait_for_selector("h1"); y.evaluate("navigator.serviceWorker.ready.then(()=>0)"); add(y, day(3), 100, 10, 1700); y.reload(); y.wait_for_selector("h1"); y.wait_for_timeout(300)
    try:
        for i, busy in enumerate([False, True]):
            (root / "docs/sw.js").write_text(SW.replace("CACHE = PREFIX + '", f"CACHE = PREFIX + 'test{i}")); PAGE["add"] = f"<!--v{i}-->"
            has = lambda: y.evaluate("document.documentElement.outerHTML").count(f"<!--v{i}-->")
            y.reload(); y.wait_for_selector("h1")
            if busy: y.click("[data-new]"); y.fill("#f-km", "150"); until(lambda: y.evaluate("caches.keys()") == ["carlife-test1" + SW.split("CACHE = PREFIX + '")[1].split("'")[0]]); y.wait_for_timeout(500); eq((has(), y.input_value("#f-km")), (0, "150"), "入力中は切り替えない"); y.click("[data-close]")
            until(has); y.wait_for_selector("[data-edit]"); eq(y.locator("[data-edit]").count(), 1, "更新後の記録")
    finally: (root / "docs/sw.js").write_text(SW); PAGE["add"] = ""; z.close()
    # CSV（Shift_JIS・新しい順）を確かめてから取り込む。読み直しても増えず、取り消せる
    z, y = page(b, viewport={"width": 390, "height": 844}); y.goto(U + "#settings"); y.wait_for_selector("#csv", state="attached")
    head = "日付,オドメーター(km),走行距離(km),給油量(L),給油金額(円),単価(円/L),燃費(km/L)\r\n"
    def csv(t, enc="cp932"): go(y, "settings"); y.set_input_files("#csv", {"name": "a.csv", "mimeType": "text/csv", "buffer": (head + t).encode(enc)}); y.wait_for_timeout(150)
    body = '2026/6/10,"8,700",300,6.5,1105,170,46.2\r\n2026/5/20,8400,200,abc,700,170,50\r\n2026/5/1,8200,200,8,1360,170,50\r\n2026/4/20,8000,200,4,680,170,\r\n2026/4/1,7800,,7,1190,170,\r\n'
    csv(body); y.select_option("#f-vehicleId", "v-bike"); t = y.inner_text("#sheet"); assert "4件を「バイク」" in t and "読めない行が1件" in t and "abc" in t, t; y.screenshot(path=out / "sp-csv.png")
    y.click('[data-show="all"]'); eq(y.locator(".crow").count(), 5, "行数"); y.locator(".crow").nth(1).locator('[data-pick$=":full"]').click(); assert "50.0 km/L" in y.locator(".crow").nth(1).inner_text(); y.locator(".crow").nth(1).locator('[data-pick$=":full"]').click()
    y.click("[data-ok]"); y.wait_for_timeout(200); eq(y.locator("[data-edit]").count(), 4, "CSVの取り込み"); assert "バイク" in y.inner_text(".top"); assert "33.3 km/L" in y.inner_text("#main"); y.click("#toast button"); y.wait_for_timeout(150); eq(y.locator("[data-edit]").count(), 0, "取り込みの取り消し")
    csv(body, "utf-8-sig"); y.click("[data-ok]"); y.wait_for_timeout(200); csv(body); assert "0件を" in y.inner_text("#sheet") and y.is_disabled("[data-ok]"), "読み直し"; y.click("[data-close]")
    csv("2026/7/1,9000,300,6,,,50\r\n"); y.click("[data-ok]"); y.wait_for_timeout(200); assert "金額なし" in y.inner_text("#main"); y.locator("[data-edit]").first.click(); y.fill("#f-memo", "x"); y.click("[data-ok]"); y.wait_for_selector("#sheet", state="hidden"); go(y, "analysis"); assert "NaN" not in y.inner_text("#main"); z.close()
    # 家計簿のファイルから店名を入れる。確かなものだけ選んでおき、家計簿の内容は保存しない
    z, y = page(b, viewport={"width": 390, "height": 844}); y.goto(U + "#settings"); y.wait_for_selector("#csv", state="attached")
    csv("2026/5/1,8000,,6,1000,,\r\n2026/5/9,8300,300,6,1100,,50\r\n2026/5/20,8600,300,6,1200,,50\r\n"); y.click("[data-ok]"); y.wait_for_selector("#sheet", state="hidden")
    import json
    tx = lambda i, d, n, pl, **k: {"id": f"t{i}", "kind": "tx", "updatedAt": 1, "data": {"type": "payment", "date": d, "amount": n, "place": pl, "tags": ["k08-7"], "memo": "秘密のメモ", **k}}
    bk = json.dumps({"app": "kakeibo", "version": 15, "records": [{"id": "k08-7", "kind": "tag", "updatedAt": 1, "data": {"name": "ガソリン", "parent": None}}, tx(1, "2026-05-01", 1000, "みほん石油 <駅前>"), tx(2, "2026-05-11", 1100, "国道のスタンド"), tx(3, "2026-05-20", 777, "秘密の店", tags=[])]})
    go(y, "settings"); y.set_input_files("#book", {"name": "k.json", "mimeType": "application/json", "buffer": bk.encode()}); y.wait_for_timeout(150); t = y.inner_text("#sheet")
    assert "1件の給油記録" in t and "2日あと" in t and "見つからない記録が1件" in t and "秘密" not in t, t; y.locator(".shop").first.select_option("国道のスタンド"); assert "2件の給油記録" in y.inner_text("#sheet"); y.screenshot(path=out / "sp-shops.png")
    y.click("[data-ok]"); y.wait_for_timeout(200); go(y, "history"); t = y.inner_text("#main"); assert "みほん石油 <駅前>" in t and "国道のスタンド" in t and "店名なし" in t, t; y.click("#toast button"); y.wait_for_timeout(150); eq(y.inner_text("#main").count("店名なし"), 3, "店名の取り消し")
    assert "秘密" not in y.evaluate("import('./js/store.js').then(S=>S.makePack().text)"), "家計簿の内容を保存しない"; z.close()
    # 整備と車検。内訳あり・合計だけ・金額なしで記録し、給油の集計は変えない
    z, y = page(b, viewport={"width": 390, "height": 844}); y.goto(U); y.wait_for_selector(".empty"); add(y, day(30), 1000, 10, 1700); add(y, day(10), 1200, 10, 1700)
    sv = lambda t: (y.click("[data-new]"), y.locator('[data-rec="service"][aria-pressed="false"]').count() and y.click('[data-rec="service"]'), y.click(f'#sheet [data-type="{t}"]'))
    ok = lambda: (y.click("[data-ok]"), y.wait_for_selector("#sheet", state="hidden"))
    y.click("[data-new]"); y.click('[data-rec="service"]'); y.click("[data-ok]"); assert "種類を選んで" in y.inner_text("#pre") and y.is_visible("#sheet"); y.click("[data-close]")
    sv("oil"); y.fill("#f-title", "<b>5W-30</b>"); y.fill("#f-km", "1150"); y.fill("#f-parts", "5,000"); y.fill("#f-labor", "1800"); eq(y.input_value("#f-yen"), "6800", "内訳の合計"); y.fill("#f-date", day(12)); y.screenshot(path=out / "sp-oil.png"); ok()
    sv("tire"); eq(y.locator("#f-parts").count(), 1, "依頼の内訳"); y.fill("#f-yen", "40000"); y.fill("#f-labor", "8000"); eq(y.input_value("#f-yen"), "40000", "入れた合計は保つ"); assert "32,000円" in y.inner_text("#pre"); y.fill("#f-labor", ""); ok()
    sv("parts"); y.fill("#f-parts", "900"); y.click('[data-by="self"]'); eq((y.input_value("#f-yen"), y.locator("#f-labor").count()), ("900", 0), "自分で作業"); ok()
    sv("wash"); eq(y.locator("#f-labor").count(), 0, "洗車に工賃はない"); ok()
    sv("inspect"); y.fill("#f-date", day(5)); y.fill("#f-until", day(-725)); y.fill("#f-insurance", "17650"); y.fill("#f-tax", "24600"); y.fill("#f-stamp", "2300"); y.fill("#f-parts", "12000"); y.fill("#f-labor", "30000"); eq(y.input_value("#f-yen"), "86550", "車検の合計"); y.screenshot(path=out / "sp-inspect.png"); ok()
    t = y.inner_text("#main"); assert "あと725日" in t and "20.0km/L" in y.inner_text(".big") and "最近の整備・車検" in t, t; y.screenshot(path=out / "sp-home-service.png", full_page=True)
    y.click('[data-go="history:service"]'); y.wait_for_timeout(100); t = y.inner_text("#main"); eq(y.locator("[data-edit]").count(), 5, "整備の件数"); assert "<b>5W-30</b>" in t and "部品代 5,000円・工賃 1,800円" in t and "1,150 km" in t and "金額なし" in t and "自分で作業" in t, t; eq(y.evaluate("document.documentElement.scrollWidth-innerWidth"), 0, "横はみ出し"); y.screenshot(path=out / "sp-service.png", full_page=True)
    y.click('[data-only="oil"]'); eq(y.locator("[data-edit]").count(), 1, "種類で絞る"); y.locator("[data-edit]").click(); eq([y.input_value(f"#f-{k}") for k in ["km", "parts", "labor", "yen"]], ["1150", "5000", "1800", "6800"], "直す画面"); y.fill("#f-labor", "2000"); eq(y.input_value("#f-yen"), "7000", "直した合計"); ok(); assert "7,000円" in y.inner_text("#main")
    y.locator("[data-edit]").click(); y.click("[data-del]"); y.wait_for_timeout(100); eq(y.locator("[data-edit]").count(), 4, "整備の削除"); y.click("#toast button"); y.wait_for_timeout(150); eq(y.locator("[data-edit]").count(), 1, "元に戻すと、絞り込みも戻る"); y.click('[data-only=""]'); eq(y.locator("[data-edit]").count(), 5, "すべて")
    y.click('[data-step="1"]'); y.wait_for_timeout(80); assert "まだありません" in y.inner_text("#main"); y.click('[data-hist="fill"]'); assert "給油記録はまだ" in y.inner_text("#main"); y.click('[data-step="1"]'); y.wait_for_timeout(80)
    f5 = export(y); z2, y2 = page(b, viewport={"width": 1280, "height": 860}); y2.goto(U); y2.wait_for_selector(".empty"); load(y2, f5); assert "給油記録2件と、整備・車検の記録5件" in y2.inner_text("#sheet"), y2.inner_text("#sheet"); y2.click("[data-ok]"); y2.wait_for_timeout(150); assert "車・給油2件・整備5件" in y2.inner_text("#main"); load(y2, f5); assert "記録5件は、すべて" in y2.inner_text("#sheet"); y2.click("[data-close]")
    go(y2, "home"); y2.screenshot(path=out / "pc-home-service.png", full_page=True); go(y2, "history"); y2.click('[data-hist="service"]'); y2.locator("[data-edit]").nth(1).click(); y2.screenshot(path=out / "pc-service-form.png"); y2.click("[data-close]"); y2.click("[data-new]"); eq(y2.locator('[data-rec="service"][aria-pressed="true"]').count(), 1, "整備の履歴からの入力"); y2.click("[data-close]"); z2.close()
    go(y, "settings"); y.click('[data-vedit="v-car"]'); y.click("[data-vdel]"); assert "給油2件・整備5件" in y.inner_text("#sheet"); y.click("[data-close]"); z.close()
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
