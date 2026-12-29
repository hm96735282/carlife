"""docs/ の中身から sw.js を作り、テストを通す。画面のファイルを変えたら、必ず実行する: python3 build.py"""
import hashlib, json, subprocess, sys
from pathlib import Path

docs = Path(__file__).parent / "docs"
files = sorted(p for p in docs.rglob("*") if p.is_file() and p.name not in ("sw.js", ".nojekyll", "index.html"))
digest = hashlib.sha256(b"".join(p.relative_to(docs).as_posix().encode() + p.read_bytes() for p in [docs / "index.html", *files])).hexdigest()[:12]
names = json.dumps(["./", *(p.relative_to(docs).as_posix() for p in files)])
(docs / ".nojekyll").touch()
(docs / "sw.js").write_text(
    f"""// build.py が作るファイル。通信なしでも開けるように、画面のファイルを端末に保存する
const PREFIX = 'carlife-', CACHE = PREFIX + '{digest}';
const FILES = {names};
const fill = () => caches.open(CACHE).then((c) => c.addAll(FILES.map((u) => new Request(u, {{ cache: 'reload' }}))));
self.addEventListener('install', (e) => {{
  e.waitUntil(fill().then(() => self.skipWaiting()));
}});
// 同じ場所に置いた、ほかのアプリの保存分は消さない
self.addEventListener('activate', (e) => {{
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
}});
self.addEventListener('fetch', (e) => {{
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const page = e.request.mode === 'navigate',
    hit = caches.open(CACHE).then((c) => c.match(page ? './' : e.request));
  e.respondWith(hit.then((r) => r || fetch(e.request)));
  // 同じ場所のほかのアプリに保存分を消されていたら、開いたときに入れ直す
  if (page) e.waitUntil(hit.then((r) => r || fill()).catch(() => {{}}));
}});
""",
    encoding="utf-8",
)
print("sw.js", digest)
sys.exit(subprocess.run(["npm", "test", "--silent"], cwd=docs.parent).returncode)
