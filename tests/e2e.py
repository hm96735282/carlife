"""ブラウザでの通し確認。playwright が必要: python3 tests/e2e.py [ブラウザのパス]"""
import re, functools, http.server, sys, tempfile, threading, time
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
    assert re.fullmatch(r"カーライフ記録-(スマホ|PC)-\d{4}-\d\d-\d\d-\d{4}\.json", d.value.suggested_filename), d.value.suggested_filename
    g.wait_for_timeout(100); return d.value.path()
def load(g, f):
    go(g, "settings"); g.set_input_files("#file", {"name": "給油記録-PC-2026-12-01-0900.json", "mimeType": "application/json", "buffer": Path(f).read_bytes()}); g.wait_for_timeout(150)
pill = lambda g: g.inner_text(".sync")
def save(g):
    with g.expect_download() as d: g.click(".sync")
    until(lambda: pill(g) == "保存済み"); return Path(d.value.path()).read_text()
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
    go(g, "analysis"); car(g, 'v-car'); g.wait_for_timeout(80); sm = g.inner_text(".tiles"); assert "6,265 km" in sm and "1か月平均" in sm, sm
    for r in ("all", "1y"):
        g.click(f'[data-range="{r}"]'); g.wait_for_timeout(60); sm = g.inner_text(".tiles")
        for k, t in (("eco", "ごとの燃費"), ("yen", "ごとのガソリン代"), ("km", "ごとの走行距離")):
            g.click(f'[data-metric="{k}"]'); g.wait_for_timeout(60); assert t in g.inner_text("#main h2") and g.locator("#c0 .dot" if k == "eco" else "#c0 .col").count() >= 1, (r, k); eq(g.inner_text(".tiles"), sm, "サマリーは変わらない"); eq(g.locator("#main .seg").count(), 1, "期間の切り替えは1つ")
    g.screenshot(path=out / "pc-analysis.png", full_page=True); go(g, "settings"); g.screenshot(path=out / "pc-settings.png")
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
    m.click("[data-new]"); m.fill("#f-km", "5650"); m.fill("#f-litres", "５"); m.fill("#f-yen", "850"); eq(m.locator("#f-unit").count(), 0, "単価の欄はない"); assert "大きい値" in m.inner_text("#pre") and "単価 170.0円/L" in m.inner_text("#pre"); m.click("[data-ok]"); assert m.is_visible("#sheet"); m.fill("#f-km", "5900"); m.screenshot(path=out / "sp-form.png"); m.click("[data-close]")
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
    # 前にCSVや家計簿から取り込んだ記録（金額なし・店名あり）も、そのまま読めて直せる
    import json
    z, y = page(b, viewport={"width": 390, "height": 844}); y.goto(U); y.wait_for_selector(".empty"); old = out / "old.json"
    fl = lambda d, o, n, pl: {"id": f"csv-v-car-{d}-{o}", "kind": "fill", "updatedAt": 5, "deleted": False, "data": {"vehicleId": "v-car", "date": d, "odo": o, "litres": 6, "yen": n, "full": True, "missed": False, "place": pl, "memo": ""}}
    old.write_text(json.dumps({"app": "carlife", "version": 2, "createdAt": 1, "records": [{"id": "v-car", "kind": "vehicle", "updatedAt": 2, "deleted": False, "data": {"name": "車", "type": "car", "order": 1}}, fl("2026-05-01", 8000, 1000, "みほん石油 <駅前>"), fl("2026-05-09", 8300, 0, "国道のスタンド")]}))
    load(y, old); t = y.inner_text("#main"); assert "CSV" not in t, t; y.click("[data-ok]"); y.wait_for_timeout(150); go(y, "history"); t = y.inner_text("#main"); assert "みほん石油 <駅前>" in t and "国道のスタンド" in t and "金額なし" in t and "50.0 km/L" in t, t
    y.locator("[data-edit]").first.click(); y.fill("#f-place", "手入力の店"); y.click("[data-ok]"); y.wait_for_selector("#sheet", state="hidden"); assert "手入力の店" in y.inner_text("#main"); go(y, "analysis"); assert "NaN" not in y.inner_text("#main"); z.close()
    # 整備と車検。内訳あり・合計だけ・金額なしで記録し、給油の集計は変えない
    z, y = page(b, viewport={"width": 390, "height": 844}); y.goto(U); y.wait_for_selector(".empty"); add(y, day(30), 1000, 10, 1700); add(y, day(10), 1200, 10, 1700)
    COST = {"goods", "insure", "park", "toll", "cartax", "body", "license"}
    def sv(t):
        k = "cost" if t in COST else "fix"; y.click("[data-new]")
        if y.locator(f'[data-rec="{k}"][aria-pressed="false"]').count(): y.click(f'[data-rec="{k}"]')
        y.click(f'#sheet [data-type="{t}"]')
    ok = lambda: (y.click("[data-ok]"), y.wait_for_selector("#sheet", state="hidden"))
    y.click("[data-new]"); y.click('[data-rec="fix"]'); y.click("[data-ok]"); assert "種類を選んで" in y.inner_text("#pre") and y.is_visible("#sheet"); y.click("[data-close]")
    sv("oil"); y.fill("#f-title", "<b>5W-30</b>"); y.fill("#f-km", "1150"); y.fill("#f-parts", "5,000"); y.fill("#f-labor", "1800"); eq(y.input_value("#f-yen"), "6800", "内訳の合計"); y.fill("#f-date", day(12)); y.screenshot(path=out / "sp-oil.png"); ok()
    sv("tire"); eq(y.locator("#f-parts").count(), 1, "依頼の内訳"); y.fill("#f-yen", "40000"); y.fill("#f-labor", "8000"); eq(y.input_value("#f-yen"), "40000", "入れた合計は保つ"); assert "32,000円" in y.inner_text("#pre"); y.fill("#f-labor", ""); ok()
    sv("parts"); y.fill("#f-parts", "900"); y.click('[data-by="self"]'); eq((y.input_value("#f-yen"), y.locator("#f-labor").count()), ("900", 0), "自分で作業"); ok()
    sv("wash"); eq(y.locator("#f-labor").count(), 0, "洗車に工賃はない"); ok()
    sv("inspect"); y.fill("#f-date", day(5)); y.fill("#f-until", day(-725)); y.fill("#f-insurance", "17650"); y.fill("#f-tax", "24600"); y.fill("#f-stamp", "2300"); y.fill("#f-labor", "42000"); eq(y.input_value("#f-yen"), "86550", "車検の合計"); eq(y.locator("#f-parts").count(), 0, "車検の部品代は、一緒にした整備に入れる"); y.screenshot(path=out / "sp-inspect.png"); ok()
    t = y.inner_text("#main"); assert "あと725日" in t and "20.0km/L" in y.inner_text(".big") and "最近の整備" in t, t; y.screenshot(path=out / "sp-home-service.png", full_page=True)
    y.click('[data-go="history:fix"]'); y.wait_for_timeout(100); t = y.inner_text("#main"); eq(y.locator("[data-edit]").count(), 5, "整備の件数"); assert "<b>5W-30</b>" in t and "1,150 km" in t and "– km" in t and "自分で作業" in t and "円" not in t, t
    y.click('[data-hist="cost"]'); t = y.inner_text("#main"); eq(y.locator("[data-edit]").count(), 9, "費用の件数（金額のある整備4件と、車検の法定費用3件と、給油2件）"); assert "車検で払った総額 86,550円" in t and "42,000円" in t and "基本料" in t and "自賠責保険料" in t and "車検で支払い" in t, t; assert "部品代 5,000円・工賃 1,800円" in t and "ガソリン" in t and "170.0円/L" in t and "金額の入っていない記録が1件" in t and "種類ごとの合計" in t and "金額なし1件" in t, t; y.click('[data-only="fuel"]'); eq(y.locator("[data-edit]").count(), 2, "ガソリン"); y.locator("[data-edit]").first.click(); assert "給油を直す" in y.inner_text("#sheet"); y.click("[data-close]"); y.screenshot(path=out / "sp-cost.png"); y.click('[data-hist="fix"]'); eq(y.evaluate("document.documentElement.scrollWidth-innerWidth"), 0, "横はみ出し"); y.screenshot(path=out / "sp-service.png", full_page=True)
    # 前回の交換からの距離。オイルは1,150 kmで交換し、最新の給油が1,200 km。タイヤは今日の交換で、後の記録がない
    t = y.inner_text(".laps"); assert "オイル交換から" in t and "50 km" in t and "約" not in t and "タイヤ交換から" in t and "交換後の記録なし" in t, t; eq(y.locator(".lap").count(), 0, "初めての交換")
    # オイルフィルター。これまでの記録は「未記入」。交換したと付けると距離が出て、もう一度押すと未記入に戻る
    assert "フィルター交換から" in t and "記録なし" in t and "フィルターは未記入" in y.inner_text("#main"), t
    oil = y.locator("[data-edit]", has_text="5W-30"); oil.click(); eq(y.locator('[data-filter][aria-pressed="true"]').count(), 0, "未記入"); y.click('[data-filter="true"]'); y.click('[data-filter="true"]'); eq(y.locator('[data-filter][aria-pressed="true"]').count(), 0, "未記入に戻す"); y.click('[data-filter="true"]'); y.screenshot(path=out / "sp-filter.png"); ok()
    r = y.locator(".laps .row", has_text="フィルター").inner_text(); assert "50 km" in r and "未記入" not in r, r; assert "フィルターも交換" in oil.inner_text()
    sv("oil"); y.fill("#f-date", day(11)); y.click('[data-filter="false"]'); ok(); r = y.locator(".laps .row", has_text="フィルター").inner_text(); assert "50 km" in r and "未記入" not in r, r; y.locator("[data-edit]", has_text="オイル交換").first.click(); eq(y.locator('[data-filter="false"][aria-pressed="true"]').count(), 1, "していない"); y.click("[data-del]"); y.wait_for_timeout(100)
    sv("oil"); y.fill("#f-date", day(25)); ok(); t = y.locator(".lap").inner_text(); assert t.startswith("前回から 約") and "km" in t, t; y.click('[data-only="wash"]'); eq(y.locator(".laps").count(), 0, "ほかの種類に絞ったら出さない"); y.click('[data-only="oil"]'); eq(y.locator(".laps .row").count(), 2, "オイルとフィルターだけ"); y.locator("[data-edit]").last.click(); y.click("[data-del]"); y.wait_for_timeout(100); y.click('[data-only=""]')
    # 走行距離の推測。前後の給油の間だけ「約」を付けて出し、手で入れたら実際の値になる。書き出しには入れない
    assert "約" not in y.inner_text("#main"); sv("wash"); assert "次の給油を記録すると" in y.inner_text("#guess"); y.fill("#f-date", day(20)); assert "約1,080 km" in y.inner_text("#guess") and "1,000 km" in y.inner_text("#guess"), y.inner_text("#guess"); y.screenshot(path=out / "sp-guess-form.png"); ok()
    gs = y.locator("#main .guess"); eq(gs.count(), 1, "推測の表示"); assert "約1,080 km" in gs.inner_text() and "推測" in gs.inner_text(); r = y.evaluate("new Promise(ok=>{const q=indexedDB.open('carlife');q.onsuccess=()=>{const a=q.result.transaction('records').objectStore('records').getAll();a.onsuccess=()=>{q.result.close();ok(a.result.filter(r=>r.kind==='service'&&r.data.type==='wash').map(r=>r.data.odo))}}})"); eq(r, [None, None], "推測は保存しない")
    y.locator("[data-edit]", has=y.locator("small", has_text="推測")).click(); eq(y.input_value("#f-km"), "", "空欄のまま"); y.fill("#f-km", "1095"); eq(y.inner_text("#guess").strip(), "", "入れたら説明を消す"); ok(); eq(gs.count(), 0, "手で直すと実際の値"); assert "1,095 km" in y.inner_text("#main"); y.locator("[data-edit]", has_text="1,095 km").click(); y.click("[data-del]"); y.wait_for_timeout(100)
    eq(y.locator("[data-edit] .kind svg").count(), 5, "種類のアイコン"); eq(y.locator(".chips .kind").count(), y.locator(".chips .chip").count() - 1, "絞り込みのアイコン")
    y.click('[data-only="oil"]'); eq(y.locator("[data-edit]").count(), 1, "種類で絞る"); y.locator("[data-edit]").click(); eq([y.input_value(f"#f-{k}") for k in ["km", "parts", "labor", "yen"]], ["1150", "5000", "1800", "6800"], "直す画面"); y.fill("#f-labor", "2000"); eq(y.input_value("#f-yen"), "7000", "直した合計"); ok(); y.click('[data-hist="cost"]'); assert "7,000円" in y.inner_text("#main"); y.click('[data-hist="fix"]'); y.click('[data-only="oil"]')
    y.locator("[data-edit]").click(); y.click("[data-del]"); y.wait_for_timeout(100); eq(y.locator("[data-edit]").count(), 4, "整備の削除"); y.click("#toast button"); y.wait_for_timeout(150); eq(y.locator("[data-edit]").count(), 1, "元に戻すと、絞り込みも戻る"); y.click('[data-only=""]'); eq(y.locator("[data-edit]").count(), 5, "すべて")
    y.click('[data-step="1"]'); y.wait_for_timeout(80); assert "まだありません" in y.inner_text("#main"); y.click('[data-hist="fill"]'); assert "給油記録はまだ" in y.inner_text("#main"); y.click('[data-step="1"]'); y.wait_for_timeout(80)
    f5 = export(y); # 件数には、消した記録3件も入る
    z2, y2 = page(b, viewport={"width": 1280, "height": 860}); y2.goto(U); y2.wait_for_selector(".empty"); load(y2, f5); assert "給油記録2件と、整備・費用の記録8件" in y2.inner_text("#sheet"), y2.inner_text("#sheet"); y2.click("[data-ok]"); y2.wait_for_timeout(150); assert "車・給油2件・整備など5件" in y2.inner_text("#main"); load(y2, f5); assert "記録5件は、すべて" in y2.inner_text("#sheet"); y2.click("[data-close]")
    go(y2, "home"); y2.screenshot(path=out / "pc-home-service.png", full_page=True); go(y2, "history"); y2.click('[data-hist="fix"]'); y2.locator("[data-edit]").nth(1).click(); y2.screenshot(path=out / "pc-service-form.png"); y2.click("[data-close]"); y2.click("[data-new]"); eq(y2.locator('[data-rec="fix"][aria-pressed="true"]').count(), 1, "整備の履歴からの入力"); y2.click("[data-close]"); z2.close()
    go(y, "history"); y.click('[data-hist="fix"]')
    sv("goods"); y.fill("#f-title", "トルクレンチ"); ok(); sv("goods"); y.fill("#f-place", "架空の店"); ok(); eq(y.locator(".row .name").all_inner_texts(), ["トルクレンチ"], "品名を大きく出す"); t = y.inner_text("#main"); assert "物品購入" in y.locator(".row", has_text="トルクレンチ").inner_text() and "品名なし" in t, t
    y.click('[data-only="goods"]'); y.locator("[data-edit]").first.click(); y.click('#sheet [data-type="parts"]'); ok(); eq(y.locator('[data-hist="fix"][aria-pressed="true"]').count(), 1, "費用に出ない整備に変えたら、整備の履歴に移る"); y.click("#toast button"); y.wait_for_timeout(150); y.click('[data-hist="cost"]')
    for i in range(2): y.click('[data-only="goods"]'); y.locator("[data-edit]").first.click(); y.click("[data-del]"); y.wait_for_timeout(100)
    go(y, "settings"); y.click('[data-vedit="v-car"]'); y.click("[data-vdel]"); assert "給油2件・整備など5件" in y.inner_text("#sheet"); y.click("[data-close]"); z.close()
    # 点検・車検は1つのチップにまとめ、中で選ぶ。保険は会社・保険料・満期日を記録する
    z, y = page(b, viewport={"width": 390, "height": 844}); y.goto(U); y.wait_for_selector(".empty")
    y.click("[data-new]"); y.click('[data-rec="fix"]'); assert "未分類" not in y.inner_text("#sheet"); y.click('#sheet [data-type="inspect"]'); eq((y.locator("#f-until").count(), y.locator("#f-tax").count()), (1, 1), "車検の欄"); y.click('[data-insp="check12"]'); eq((y.locator("#f-until").count(), y.locator("#f-tax").count(), y.locator("[data-insp]").count()), (0, 0, 3), "点検の欄"); y.fill("#f-labor", "15000"); y.screenshot(path=out / "sp-check.png"); ok()
    sv("insure"); y.fill("#f-place", "みほん損保"); y.fill("#f-yen", "42000"); y.fill("#f-until", day(-300)); y.screenshot(path=out / "sp-insure.png"); ok()
    go(y, "history"); y.click('[data-hist="fix"]'); t = y.inner_text("#main"); assert "12か月点検" in t and "みほん損保" not in t, t; y.click('[data-hist="cost"]'); t = y.inner_text("#main"); assert "満期\u00a0" in t and "みほん損保" in t and "15,000円" in t, t; go(y, "home"); t = y.inner_text("#main"); assert "最近の整備" in t and "そのほかの費用" in t, t
    # 家計簿からの取り込み。確認画面で直し、読み直しても二重にならず、書き出して渡せる
    kt = lambda i, n, up=None, **o: {"id": i, "kind": "tag", "updatedAt": 1, "deleted": False, "data": {"name": n, "parent": up, **o}}
    kx = lambda i, n, yen, tags, place="", item="": {"id": i, "kind": "tx", "updatedAt": 1, "deleted": False, "data": {"type": "payment", "date": day(n), "amount": yen, "tags": tags, "place": place, "item": item, "memo": ""}}
    book = out / "kakeibo.json"; book.write_text(json.dumps({"app": "kakeibo", "version": 15, "createdAt": 1, "records": [kt("k08", "車・バイク", type="payment"), kt("fix", "整備", "k08"), kt("p", "部品代", "fix"), kt("l", "工賃", "fix"), kt("g", "工具・整備用品", "fix"), kt("law", "車検法定費用", "k08", marks=["m08"]), kt("tax", "自動車重量税", "law"), kt("ins", "自賠責保険料", "law"), kt("any", "任意保険", "k08"), kt("gas", "ガソリン", "k08"), kt("park", "駐車場", "k08"), kt("road", "高速料金", "k08"), kt("lic", "免許・教習", "k08"), kt("cyc", "自転車", "k08"), kt("w", "洗車", "k08"), kt("m03", "車", group=True), kt("m04", "バイク", group=True), kt("m08", "車検", group=True),
        kx("w1", 5, 700, ["w", "m03"], "みほん洗車場"), kx("w2", 40, 700, ["w", "m03"], "みほん洗車場"), kx("o1", 60, 5200, ["p", "m04"], "架空オート", "エンジンオイル <b>10W-40</b>"), kx("o2", 60, 1500, ["l", "m04"], "架空オート"), kx("c1", 90, 14000, ["l"], "架空自動車", "法定点検"), kx("s1", 200, 24600, ["tax", "m03"], "架空自動車"), kx("s2", 200, 17650, ["ins", "m03"], "架空自動車"), kx("s3", 200, 38000, ["l", "m03"], "架空自動車", "24ヶ月点検"), kx("g1", 20, 2980, ["g"], "架空ホームセンター", "トルクレンチ"), kx("i1", 0, 42000, ["any", "m03"], "みほん損保"),
        kx("k1", 10, 800, ["park", "m03"], "駅前駐車場"), kx("k2", 12, 600, ["park"], "市営駐車場"), kx("r1", 12, 2400, ["road", "m03"]), kx("e1", 15, 3000, ["cyc", "m03"]), kx("e2", 16, 1000, ["cyc", "m04"]), kx("e3", 17, 2500, ["lic"], "", "免許の更新"), kx("f1", 3, 5000, ["gas"]), kx("x1", 3, 999, [], "秘密の店")]}))
    pick = lambda q: (go(q, "settings"), q.set_input_files("#book", {"name": "k.json", "mimeType": "application/json", "buffer": book.read_bytes()}), q.wait_for_timeout(150))
    sec = lambda q, k: (q.click(f'[data-sec="{k}"] > summary'), q.wait_for_timeout(100))
    # 家計簿の分類の更新。変わる内容を見せ、変えた分だけのファイルを作る。このアプリの記録は変えない
    go(y, "settings"); y.set_input_files("#regroup", {"name": "k.json", "mimeType": "application/json", "buffer": book.read_bytes()}); y.wait_for_timeout(150); t = y.inner_text("#sheet"); assert "車検法定費用 › 自動車重量税" in t and "→ 税金 › 自動車重量税" in t and "秘密の店" not in t, t; y.screenshot(path=out / "sp-regroup.png")
    # まとまった車検の費用を分ける。合計が合うまで書き出せない
    y.click("[data-close]"); bj = json.loads(book.read_text()); bj["records"].append(kx("v1", 300, 80000, ["l", "m03"], "架空自動車", "車検一式")); y.set_input_files("#regroup", {"name": "k.json", "mimeType": "application/json", "buffer": json.dumps(bj).encode()}); y.wait_for_timeout(150); y.check('[data-cuton="v1"]'); cv = lambda k: f'[data-cutv="v1"][data-k="{k}"]'
    y.type(cv("tax"), "24600"); assert "あと55,400円" in y.inner_text('[data-left="v1"]') and y.is_disabled("[data-ok]"); y.type(cv("insurance"), "17650"); y.type(cv("basic"), "90000"); assert "多く" in y.inner_text('[data-left="v1"]'); y.fill(cv("basic"), ""); y.click('[data-cutrest="v1"]'); eq(y.input_value(cv("basic")), "37750", "残りを基本料に"); assert y.is_enabled("[data-ok]") and "合いました" in y.inner_text('[data-left="v1"]'); y.screenshot(path=out / "sp-regroup-cut.png"); eq(y.evaluate("document.querySelector('.body').scrollWidth-document.querySelector('.body').clientWidth"), 0, "横はみ出し")
    with y.expect_download() as d: y.click("[data-ok]")
    assert d.value.suggested_filename.startswith("家計簿の更新用-"); j = json.loads(Path(d.value.path()).read_text()); assert j["app"] == "kakeibo" and j["records"] and {r["id"]: r["data"]["amount"] for r in j["records"] if r["kind"] == "tx"} == {"v1": 37750, "v1~car-tax": 24600, "v1~car-insurance": 17650}, j; y.wait_for_selector("#sheet", state="hidden")
    pick(y); t = y.inner_text("#sheet"); assert "9件を取り込みます" in t.replace("\n", "") and "決まっていない3件" in t and "ガソリン1件" in t and "未分類: 自転車" in t and "高速料金" in t and "重なっているかもしれない" in t and "秘密の店" not in t, t; y.screenshot(path=out / "sp-book.png"); eq(y.evaluate("document.querySelector('.body').scrollWidth-document.querySelector('.body').clientWidth"), 0, "確認画面の横はみ出し")
    sec(y, "oil"); t = y.inner_text('[data-sec="oil"]'); assert "<b>10W-40</b>" in t and "2件をまとめています" in t and "6,700円" in t, t; y.locator('[data-sec="oil"]').scroll_into_view_if_needed(); y.screenshot(path=out / "sp-book-oil.png")
    y.click('[data-cut="book-o1"]'); assert "まとめ直す" in y.inner_text("#sheet"); y.locator('[data-cut="book-o1"]').first.click(); assert "まとめ直す" not in y.inner_text("#sheet")
    sec(y, "inspect"); assert "どちらか不明" in y.inner_text('[data-kind="book-c1"]') and "分かりません" in y.inner_text('[data-sec="inspect"]'); y.select_option('[data-kind="book-c1"]', "check12"); assert "分かりません" not in y.inner_text('[data-sec="inspect"]'); y.select_option('[data-ride="book-c1"]', "v-bike"); y.locator('[data-sec="inspect"]').scroll_into_view_if_needed(); y.screenshot(path=out / "sp-book-inspect.png")
    y.select_option('[data-bulk=""]', "v-car"); sec(y, "toll"); y.uncheck('[data-use="book-r1"]'); eq(y.locator('[data-kind="book-r1"]').count(), 0, "外した記録"); y.click('[data-all="toll"]'); assert y.is_checked('[data-use="book-r1"]')
    assert "12件を取り込みます" in y.inner_text(".pre").replace("\n", ""), y.inner_text(".pre"); y.click("[data-ok]"); y.wait_for_selector("#sheet", state="hidden"); assert "12件を取り込みました（車 8件、バイク 3件、共通 1件）" in y.inner_text("#toast"), y.inner_text("#toast")
    eq(y.locator("[data-edit]").count(), 13, "取り込み後の費用（車検の法定費用2件を分ける）"); y.click('[data-hist="fix"]'); eq(y.locator("[data-edit]").count(), 4, "取り込み後の整備"); y.click('[data-hist="cost"]'); y.click('[data-only="unsorted"]'); t = y.inner_text("#main"); assert "自転車" in t and "1件・3,000円" in t, t; y.screenshot(path=out / "sp-unsorted.png", full_page=True)
    y.click('[data-only="park"]'); eq(y.locator("[data-edit]").count(), 2, "駐車場")
    # 前の版で未分類として取り込んだ駐車場を、すべての乗り物でまとめて付け替える
    y.evaluate("""()=>new Promise(ok=>{const q=indexedDB.open('carlife');q.onsuccess=()=>{const t=q.result.transaction('records','readwrite'),s=t.objectStore('records');s.getAll().onsuccess=e=>e.target.result.filter(r=>r.data.type==='park').forEach((r,i)=>{r.data.type='unsorted';if(i)r.data.vehicleId='v-bike';s.put(r)});t.oncomplete=ok}})"""); y.reload(); y.wait_for_selector(".top"); y.click('[data-hist="cost"]'); y.click('[data-only="unsorted"]')
    y.click('[data-retype="駐車場"]'); eq(y.input_value("#f-to"), "park", "種類の案"); assert "車 1件、バイク 1件" in y.inner_text("#sheet"); y.screenshot(path=out / "sp-retype.png"); y.click("[data-ok]"); y.wait_for_selector("#sheet", state="hidden"); assert "2件を「駐車場」" in y.inner_text("#toast") and y.locator('[data-retype="駐車場"]').count() == 0, y.inner_text("#toast")
    y.click("#toast button"); y.wait_for_timeout(150); eq(y.locator('[data-retype="駐車場"]').count(), 1, "付け替えの取り消し"); y.click('[data-retype="駐車場"]'); y.click("[data-ok]"); y.wait_for_selector("#sheet", state="hidden"); y.click('[data-retype="自転車"]'); y.click("[data-ok]"); assert "種類を選んで" in y.inner_text("#pre"); y.click("[data-close]")
    sv("toll"); eq((y.locator("#f-km").count(), y.locator("#f-until").count()), (0, 0), "高速料金の欄"); y.fill("#f-yen", "1320"); y.screenshot(path=out / "sp-toll.png"); ok(); y.click('[data-only="toll"]'); eq(y.locator("[data-edit]").count(), 2, "高速料金"); y.screenshot(path=out / "sp-toll-list.png")
    # 自動車税と、種類を選んだときの累計。年を選ぶと一覧も絞り、全期間の累計を添える。整備のページでも、選んだ種類の累計を出す
    sv("cartax"); eq((y.locator("#f-km").count(), y.locator("#f-until").count()), (0, 0), "自動車税の欄"); y.fill("#f-yen", "30500"); ok(); sv("cartax"); y.fill("#f-date", day(400)); y.fill("#f-yen", "30000"); ok(); y.click('[data-only="cartax"]'); t = y.inner_text(".sums"); assert "税金の累計費用" in t and "自動車税" in t and "85,100円" in t.replace("\n", "") and "3件" in t and "このうち24,600円は、車検で払った分" in t, t; y.screenshot(path=out / "sp-cartax.png")
    y.select_option("[data-year]", day(0)[:4]); t = y.inner_text(".sums"); assert "全期間の累計は85,100円" in t, t; eq(y.locator("[data-edit]").count(), 1 + (day(200)[:4] == day(0)[:4]), "年で絞る"); y.select_option("[data-year]", ""); y.click('[data-only=""]'); eq(y.evaluate("document.documentElement.scrollWidth-innerWidth"), 0, "合計の横はみ出し"); y.screenshot(path=out / "sp-sums.png")
    y.click('[data-hist="fix"]'); eq(y.locator(".sums").count(), 0, "整備は、選んだときだけ"); y.click('[data-only="wash"]'); t = y.inner_text(".sums"); assert "洗車の累計費用" in t and "1,400円" in t.replace("\n", ""), t; y.click('[data-hist="cost"]')
    # どの税金か。内訳のない前の版の記録は自動車税、バイクなら軽自動車税として出す。車検に入れた重量税とは重ねない
    sv("cartax"); eq(y.input_value("#f-levy"), "car", "はじめは自動車税"); y.select_option("#f-levy", "weight"); y.fill("#f-date", day(190)); y.fill("#f-yen", "24600"); t = y.inner_text("#sheet"); assert "ここには入れないで" in t and "二重になります" in y.inner_text("#pre"), t; y.screenshot(path=out / "sp-levy.png")
    y.select_option("#f-levy", "env"); assert "2026年3月31日で廃止" in y.inner_text("#sheet") and "二重" not in y.inner_text("#pre"); y.select_option("#f-vehicleId", "v-bike"); eq(y.locator('#f-levy option[value="car"]').count(), 0, "バイクに自動車税はない"); y.select_option("#f-vehicleId", "v-car"); ok(); y.click('[data-hist="cost"]'); y.click('[data-only="cartax"]'); t = y.inner_text("#main"); assert "環境性能割・取得税" in y.inner_text(".sums") and "109,700円" in t.replace("\n", ""), t; y.screenshot(path=out / "sp-tax.png")
    y.evaluate("""()=>new Promise(ok=>{const q=indexedDB.open('carlife');q.onsuccess=()=>{const t=q.result.transaction('records','readwrite'),s=t.objectStore('records');s.getAll().onsuccess=e=>e.target.result.filter(r=>r.data.type==='cartax'&&r.data.levy==='car').forEach((r,i)=>{delete r.data.levy;if(i)r.data.vehicleId='v-bike';s.put(r)});t.oncomplete=ok}})"""); y.reload(); y.wait_for_selector(".top"); y.click('[data-hist="cost"]'); y.click('[data-only="cartax"]'); t = y.inner_text(".sums"); assert "自動車税" in t and "軽自動車税" not in t, t; y.click('[data-step="1"]'); y.wait_for_timeout(80); y.click('[data-only="cartax"]'); assert "軽自動車税" in y.inner_text(".sums"), y.inner_text(".sums"); y.click('[data-step="-1"]'); y.wait_for_timeout(80)
    # 修理と、まとめて入力。整備ごとに別の記録になり、日付を直すと一緒に変わる
    y.click('[data-hist="fix"]'); had = y.locator("[data-edit]").count(); sv("repair"); eq(y.locator('[data-by="self"]').count(), 1, "修理の作業した人"); y.fill("#f-title", "バンパーのキズ"); y.fill("#f-parts", "3000"); y.fill("#f-labor", "8000"); y.fill("#f-date", day(33)); y.fill("#f-place", "架空板金")
    y.click("[data-iadd]"); y.fill('[data-item="0:yen"]', "5,000"); assert "種類を選んで" in y.inner_text("#pre"); y.click("[data-ok]"); assert y.is_visible("#sheet"); y.select_option('[data-item="0:type"]', "oil"); eq(y.input_value('[data-item="0:yen"]'), "5000", "種類を選んでも金額が残る"); y.select_option('[data-item="0:filter"]', "true"); y.fill('[data-item="0:title"]', "0W-20"); y.click("[data-iadd]"); y.select_option('[data-item="1:type"]', "tire"); y.click("[data-iadd]"); y.click('[data-idel="2"]')
    t = y.inner_text("#pre"); assert "3件の合計" in t and "16,000円" in t, t; y.locator(".extra").first.scroll_into_view_if_needed(); eq(y.evaluate("document.querySelector('.body').scrollWidth-document.querySelector('.body').clientWidth"), 0, "まとめて入力の横はみ出し"); y.screenshot(path=out / "sp-together.png"); ok(); assert "3件を保存しました" in y.inner_text("#toast"); eq(y.locator("[data-edit]").count(), had + 3, "整備ごとの記録")
    row = lambda q: y.locator("[data-edit]", has_text=q); assert "修理" in row("バンパーのキズ").inner_text() and "フィルターも交換" in row("0W-20").inner_text(); y.click("#toast button"); y.wait_for_timeout(150); eq(y.locator("[data-edit]").count(), had, "まとめて元に戻す"); sv("repair"); y.fill("#f-title", "ドア"); y.click("[data-iadd]"); y.select_option('[data-item="0:type"]', "oil"); y.fill('[data-item="0:title"]', "0W-16"); y.fill('[data-item="0:yen"]', "4000"); ok()
    row("ドア").click(); assert "まとめて入れた記録: オイル交換 4,000円" in y.inner_text("#sheet"); y.fill("#f-date", day(34)); ok(); assert "1件もそろえました" in y.inner_text("#toast"); row("0W-16").click(); eq((y.input_value("#f-date"), y.input_value("#f-yen")), (day(34), "4000"), "日付がそろう"); y.click("[data-del]"); y.wait_for_timeout(100); row("ドア").click(); y.click("[data-del]"); y.wait_for_timeout(100); eq(y.locator("[data-edit]").count(), had, "1件ずつ消せる"); y.click('[data-hist="cost"]')
    # 本体代。含む合計と、除いた維持費の両方を出す
    n = lambda: int("".join(c for c in y.inner_text(".sums .yen") if c.isdigit())); y.click('[data-only=""]'); eq(y.locator(".keep").count(), 0, "本体代がなければ出さない"); was = n(); sv("body"); eq(y.locator("#f-km").count(), 0, "本体代の欄"); y.fill("#f-yen", "1500000"); y.screenshot(path=out / "sp-body-form.png"); ok(); eq(n(), was + 1500000, "本体代を含む合計"); assert f"{was:,}円" in y.inner_text(".keep"), y.inner_text(".keep")
    # 免許・講習は、どの乗り物の履歴にも「共通」として出る。種類を変えると乗り物が入り、乗り物を消しても残る
    sv("license"); eq(y.input_value("#f-vehicleId"), "", "共通から始まる"); y.fill("#f-title", "更新時講習"); y.fill("#f-yen", "3300"); y.screenshot(path=out / "sp-license.png"); ok()
    for i in range(2): y.click('[data-only="license"]'); t = y.inner_text("#main"); eq(y.locator("[data-edit]").count(), 2, "共通の記録"); assert "共通" in t and "更新時講習" in t, t; y.click('[data-step="1"]'); y.wait_for_timeout(100)
    sv("license"); y.click('[data-rec="fix"]'); eq(y.input_value("#f-vehicleId"), "v-car", "整備には乗り物が入る"); assert "免許" not in y.inner_text("#sheet .chips") and "洗車" in y.inner_text("#sheet .chips"); y.click('[data-rec="fill"]'); eq(y.input_value("#f-vehicleId"), "v-car", "給油には乗り物が入る"); y.click("[data-close]")
    go(y, "settings"); y.click('[data-vedit="v-bike"]'); y.click("[data-vdel]"); y.click("[data-ok]"); y.wait_for_timeout(150); go(y, "history"); y.click('[data-hist="cost"]'); y.click('[data-only="license"]'); eq(y.locator("[data-edit]").count(), 2, "乗り物を消しても共通は残る"); go(y, "settings"); y.click("#toast button"); y.wait_for_timeout(150); eq(y.locator("[data-vedit]").count(), 2, "乗り物を戻す"); go(y, "history"); y.click('[data-hist="cost"]')
    y.click('[data-only="inspect"]'); y.locator("[data-edit]", has_text="80,250円").click(); eq([y.input_value(f"#f-{k}") for k in ["tax", "insurance", "labor", "yen"]], ["24600", "17650", "38000", "80250"], "車検の内訳"); y.fill("#f-until", day(-500)); ok()
    pick(y); t = y.inner_text("#sheet"); assert "取り込み済みの支出15件" in t and y.locator("details").count() == 1 and y.is_disabled("[data-ok]"), t; y.screenshot(path=out / "sp-book-twin.png"); y.click("[data-close]")
    f6 = export(y); z2, y2 = page(b, viewport={"width": 1280, "height": 860}); y2.goto(U); y2.wait_for_selector(".empty"); load(y2, f6); y2.click("[data-ok]"); y2.wait_for_timeout(150); pick(y2); assert "取り込み済みの支出15件" in y2.inner_text("#sheet"), "渡した先でも二重にならない"; y2.click("[data-close]"); z2.close()
    # 取り消すと元どおりになり、読み直せば選び直せる
    z2, y2 = page(b, viewport={"width": 1280, "height": 860}); y2.goto(U); y2.wait_for_selector(".empty"); pick(y2); y2.select_option('[data-bulk=""]', "v-car"); sec(y2, "wash"); y2.screenshot(path=out / "pc-book.png"); y2.click("[data-ok]"); y2.wait_for_selector("#sheet", state="hidden"); y2.click("#toast button"); y2.wait_for_timeout(200); eq(y2.locator("[data-edit]").count(), 0, "取り消し")
    pick(y2); t = y2.inner_text("#sheet"); assert "前に取り込んで、消した記録です" in t, t; y2.click('[data-all="twin"]'); y2.click("[data-ok]"); y2.wait_for_selector("#sheet", state="hidden"); assert "取り込みました" in y2.inner_text("#toast"); z2.close(); z.close()
    # 車検証などの情報。登録して確認でき、満了日は車検の記録と1つにまとめる（値はすべて架空）
    z, y = page(b, viewport={"width": 390, "height": 844}); y.goto(U); y.wait_for_selector(".empty"); assert "未登録" in y.inner_text("[data-paper]"); y.click("[data-paper]"); y.click("[data-pedit]"); eq(y.locator("[data-doc]").count(), 0, "車は車検証だけ")
    y.click("[data-ok]"); assert "1つ以上" in y.inner_text("#pre")
    V = {"number": "見本 300 あ 00-00", "frame": "ＡＢＣ０－０００００１", "issued": day(100), "until": day(-630), "recorded": day(100), "sheetNo": "000000000000", "carId": "00000000", "owner": "<b>見本 太郎</b>", "ownerAt": "見本県見本市見本町一丁目2番地3 みほんマンション101号室", "place": "見本県見本市", "maker": "ミホン", "model": "ABC-D00", "engine": "E00", "sort": "普通", "use": "乗用", "biz": "自家用", "shape": "箱型", "seats": "5", "weight": "1500", "gross": "1775", "long": "450", "wide": "180", "high": "150", "axleFF": "900", "axleRR": "600", "size": "1.99", "fuel": "ガソリン", "typeNo": "00000", "classNo": "0000", "notes": "自動車重量税額 24,600円\n走行距離計表示値 12,000km"}
    for k, t in V.items(): y.fill(f"#f-{k}", t)
    y.select_option("#f-firstY", "2019"); y.select_option("#f-firstM", "05"); assert "令和" in y.inner_text("#era-until"); eq(y.evaluate("document.querySelector('.body').scrollWidth-document.querySelector('.body').clientWidth"), 0, "入力画面の横はみ出し")
    y.locator(".body").evaluate("e=>e.scrollTop=0"); y.screenshot(path=out / "sp-paper-form.png"); y.locator("#f-notes").scroll_into_view_if_needed(); y.screenshot(path=out / "sp-paper-form2.png")
    y.press("#f-number", "Enter"); eq(y.evaluate("document.activeElement.id"), "f-frame", "Enterで次の欄へ"); y.keyboard.press("Escape"); y.wait_for_selector("#sheet", state="hidden"); y.click("#toast button"); eq(y.input_value("#f-maker"), "ミホン", "閉じても入力に戻れる")
    ok(); t = y.inner_text("#main"); assert "ABC0-000001" in t and "<b>見本 太郎</b>" in t and "1.99 L" in t and "1500 kg" in t and "令和元年5月" in t and "あと630日" in t and "走行距離計表示値" in t and "未入力の項目" in t and "使用者の住所" in t, t
    eq(y.evaluate("document.documentElement.scrollWidth-innerWidth"), 0, "横はみ出し"); y.screenshot(path=out / "sp-paper.png", full_page=True); y.reload(); y.wait_for_selector(".papers"); go(y, "home"); assert "見本 300" in y.inner_text("[data-paper]") and "あと630日" in y.inner_text(".due"); y.screenshot(path=out / "sp-paper-home.png")
    # 車検を記録すると、車検証は前のものになる。車検の記録の日付を写せる
    sv("inspect"); assert "登録済みの車検証の満了日" in y.inner_text("#sheet"); y.fill("#f-until", day(-729)); ok(); assert "違います" in y.inner_text(".due") and "あと630日" in y.inner_text(".due"); y.click("[data-paper]"); y.click("[data-pedit]"); y.click("[data-usedue]"); eq(y.input_value("#f-until"), day(-729), "車検の記録の日付"); ok(); assert "違います" not in y.inner_text(".due") and "あと729日" in y.inner_text(".due")
    # バイクは書類を選ぶ。届出済証に満了日はない
    y.click('[data-step="1"]'); y.wait_for_timeout(80); y.click("[data-pedit]"); y.click("[data-ok]"); assert "書類の種類" in y.inner_text("#pre"); y.screenshot(path=out / "sp-paper-bike.png"); y.click('[data-doc="todoke"]'); eq(y.locator("#f-until").count(), 0, "届出済証の欄"); y.fill("#f-number", "1見本 あ 00-00"); y.fill("#f-size", "0.24"); y.screenshot(path=out / "sp-paper-todoke.png"); ok(); t = y.inner_text("#main"); assert "軽自動車届出済証" in t and "0.24 L" in t and "満了" not in t, t
    # 書き出して渡せる。消すと、氏名や住所も端末から消える
    f7 = export(y); z2, y2 = page(b, viewport={"width": 1280, "height": 860}); y2.goto(U); y2.wait_for_selector(".empty"); load(y2, f7); assert "車検証などの情報2件" in y2.inner_text("#sheet"), y2.inner_text("#sheet"); y2.click("[data-ok]"); y2.wait_for_timeout(150); go(y2, "home"); y2.click("[data-paper]"); y2.wait_for_selector(".papers"); y2.screenshot(path=out / "pc-paper.png", full_page=True); y2.click("[data-pedit]"); y2.screenshot(path=out / "pc-paper-form.png"); y2.click("[data-close]"); assert not y2.is_visible("#toast button"), "変えていなければ知らせない"
    y2.click("[data-pedit]"); y2.click("[data-pdel]"); y2.wait_for_timeout(150); assert "まだ登録していません" in y2.inner_text("#main"); raw = Path(export(y2)).read_text(); assert "見本 太郎" not in raw and "見本町" not in raw; y2.click('#nav a[href="#home"]'); load(y2, f7); y2.click("[data-ok]"); y2.wait_for_timeout(150); go(y2, "home"); assert "見本 300" in y2.inner_text("[data-paper]"), "控えから戻す"
    go(y2, "settings"); y2.click('[data-vedit="v-car"]'); y2.click("[data-vdel]"); assert "車検証などの情報" in y2.inner_text("#sheet"); y2.click("[data-ok]"); y2.wait_for_timeout(150); eq(y2.locator("[data-vedit]").count(), 1, "乗り物の削除"); y2.click("#toast button"); y2.wait_for_timeout(150); eq(y2.locator("[data-vedit]").count(), 2, "乗り物を戻す"); go(y2, "home"); car(y2, "v-car"); y2.wait_for_timeout(80); assert "見本 300" in y2.inner_text("[data-paper]"), "情報も戻る"; z2.close(); z.close()
    # 右上のボタン。給油・整備・乗り物・車検証の追加、変更、削除と取り消しを未保存として示し、押すと保存する
    z, y = page(b, viewport={"width": 1280, "height": 860}); y.goto(U); y.wait_for_selector(".empty"); eq(pill(y), "未保存なし", "最初"); y.click(".sync"); y.wait_for_selector("[data-vedit]")
    def mark(what):
        until(lambda: pill(y) == "未保存の変更あり"); y.reload(); y.wait_for_selector(".sync"); eq(pill(y), "未保存の変更あり", what + "（開き直し）")
        for v in ["history", "analysis", "paper", "settings", "home"]: y.goto(U + "#" + v); y.wait_for_timeout(60); eq(pill(y), "未保存の変更あり", what + v)
        t = save(y); y.reload(); y.wait_for_selector(".sync"); eq(pill(y), "保存済み", what + "（保存後）"); return t
    add(y, day(9), 1000, 10, 1700); assert '"odo":1000' in mark("給油の追加"); go(y, "history"); y.click("[data-edit]"); y.fill("#f-km", "1234"); y.click("[data-ok]"); assert '"odo":1234' in mark("給油の変更")
    go(y, "history"); y.click("[data-edit]"); y.click("[data-del]"); until(lambda: pill(y) == "未保存の変更あり"); y.click("#toast button"); until(lambda: y.locator("[data-edit]").count() == 1); mark("給油の削除の取り消し")
    go(y, "settings"); y.click('[data-vedit="v-car"]'); y.fill("#f-name", "赤い車"); y.click("[data-ok]"); assert "赤い車" in mark("乗り物の変更")
    # 整備・車検証は、保存の処理を直接呼ぶ。別の画面での変更も伝わる
    n = z.new_page(); n.goto(U); n.wait_for_selector(".sync")
    put = lambda js: n.evaluate("(async()=>{const S=await import('./js/store.js');await S.init(()=>{});" + js + "})()")
    SV = "{vehicleId:'v-car',type:'wash',date:'2026-12-01',by:'shop',title:'',odo:null,yen:500,parts:null,labor:null,legal:null,until:'',place:'',memo:''}"
    put("await S.put([{id:'s1',kind:'service',data:" + SV + "}])"); assert '"s1"' in mark("費用の追加"); put("await S.remove(['s1'])"); assert '"deleted":true' in mark("費用の削除")
    put("await S.put([{id:'paper-v-car',kind:'paper',data:{vehicleId:'v-car',doc:'shaken'}}])"); mark("車検証の追加"); put("await S.remove(['paper-v-car'])"); mark("車検証の削除"); z.close()
    # スマートフォンでは共有の画面を開く。途中で閉じたら未保存のまま
    z, y = page(b, viewport={"width": 390, "height": 844}, user_agent=IPHONE, has_touch=True); y.goto(U); y.wait_for_selector(".empty"); add(y, day(9), 1000, 10, 1700)
    y.evaluate("()=>{navigator.canShare=()=>true;navigator.share=async()=>{window.n=(window.n||0)+1;if(window.n===1)throw new DOMException('x','AbortError')}}")
    y.screenshot(path=out / "phone-sync.png"); y.click(".sync"); y.wait_for_timeout(150); eq(pill(y), "未保存の変更あり", "共有を閉じた"); y.click(".sync"); until(lambda: pill(y) == "保存済み"); eq(y.evaluate("window.n"), 2, "共有"); y.screenshot(path=out / "phone-sync-done.png"); z.close()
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
