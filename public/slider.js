// 鳳陽儀隊首頁輪播（取代 WOWSlider，不需要 jQuery）
// 功能：自動播放、左右箭頭、圓點、手機左右滑、滑鼠移上暫停、鍵盤左右鍵、尊重「減少動態效果」設定

const CSS = `
.hero{position:relative;width:100%;aspect-ratio:8/3;max-height:420px;overflow:hidden;background:#222;user-select:none;touch-action:pan-y}
.hero-track{display:flex;height:100%;transition:transform .6s cubic-bezier(.4,0,.2,1);will-change:transform}
.hero-slide{flex:0 0 100%;height:100%;margin:0;position:relative}
.hero-slide img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.hero-slide a{display:block;height:100%}
.hero-cap{position:absolute;left:0;right:0;bottom:0;padding:28px 20px 34px;color:#fff;font:bold 20px "Microsoft JhengHei",sans-serif;
  background:linear-gradient(transparent,rgba(0,0,0,.55));text-shadow:0 1px 3px rgba(0,0,0,.5)}
.hero-btn{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:0;cursor:pointer;
  background:rgba(0,0,0,.35);color:#fff;font-size:22px;line-height:44px;padding:0;opacity:0;transition:opacity .25s,background .25s;z-index:2}
.hero:hover .hero-btn,.hero-btn:focus-visible{opacity:1}
.hero-btn:hover{background:rgba(242,108,13,.9)}
.hero-prev{left:12px}.hero-next{right:12px}
.hero-dots{position:absolute;left:0;right:0;bottom:10px;display:flex;justify-content:center;gap:8px;z-index:2}
.hero-dots button{width:10px;height:10px;border-radius:5px;border:0;padding:0;cursor:pointer;background:rgba(255,255,255,.6);transition:width .3s,background .3s}
.hero-dots button[aria-current=true]{width:26px;background:#FF9900}
@media (hover:none){.hero-btn{opacity:.85;width:36px;height:36px;line-height:36px;font-size:18px}}
@media (max-width:768px){.hero{aspect-ratio:16/9}.hero-cap{font-size:16px;padding:20px 14px 30px}}
@media (prefers-reduced-motion:reduce){.hero-track{transition:none}}
`;

function injectCSS() {
  if (document.getElementById("hero-style")) return;
  const s = document.createElement("style"); s.id = "hero-style"; s.textContent = CSS; document.head.append(s);
}

// items: [{ image, caption, url }]；image 可以是網址或已載入的圖片網址
export function buildSlider(root, items, resolveImg) {
  injectCSS();
  root._heroStop?.();
  root.replaceChildren();
  root.classList.add("hero");
  root.setAttribute("role", "region");
  root.setAttribute("aria-roledescription", "carousel");
  root.setAttribute("aria-label", "首頁輪播");
  root.tabIndex = 0;
  if (!items.length) { root.style.display = "none"; return; }
  root.style.display = "";

  const track = document.createElement("div"); track.className = "hero-track";
  items.forEach((it, i) => {
    const fig = document.createElement("figure"); fig.className = "hero-slide";
    fig.setAttribute("aria-roledescription", "slide");
    fig.setAttribute("aria-label", `${i + 1} / ${items.length}`);
    const img = document.createElement("img");
    img.alt = it.caption || "鳳陽儀隊";
    img.loading = i === 0 ? "eager" : "lazy";
    img.decoding = "async";
    resolveImg ? resolveImg(img, it.image) : (img.src = it.image);
    let holder = fig;
    if (it.url) { const a = document.createElement("a"); a.href = it.url; if (/^https?:/.test(it.url)) { a.target = "_blank"; a.rel = "noopener"; } fig.append(a); holder = a; }
    holder.append(img);
    if (it.caption) { const c = document.createElement("figcaption"); c.className = "hero-cap"; c.textContent = it.caption; holder.append(c); }
    track.append(fig);
  });
  root.append(track);
  if (items.length === 1) return;

  const prev = document.createElement("button"); prev.className = "hero-btn hero-prev"; prev.type = "button"; prev.setAttribute("aria-label", "上一張"); prev.textContent = "‹";
  const next = document.createElement("button"); next.className = "hero-btn hero-next"; next.type = "button"; next.setAttribute("aria-label", "下一張"); next.textContent = "›";
  const dots = document.createElement("div"); dots.className = "hero-dots";
  items.forEach((_, i) => {
    const d = document.createElement("button"); d.type = "button"; d.setAttribute("aria-label", `第 ${i + 1} 張`);
    d.onclick = () => go(i, true); dots.append(d);
  });
  root.append(prev, next, dots);

  let index = 0, timer = null, paused = false;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function go(i, user) {
    index = (i + items.length) % items.length;
    track.style.transform = `translateX(${-index * 100}%)`;
    [...dots.children].forEach((d, j) => d.setAttribute("aria-current", String(j === index)));
    if (user) restart();
  }
  function restart() { clearInterval(timer); if (!reduce && !paused) timer = setInterval(() => go(index + 1), 5000); }
  prev.onclick = () => go(index - 1, true);
  next.onclick = () => go(index + 1, true);
  root.addEventListener("mouseenter", () => { paused = true; clearInterval(timer); });
  root.addEventListener("mouseleave", () => { paused = false; restart(); });
  root.addEventListener("focusin", () => { paused = true; clearInterval(timer); });
  root.addEventListener("focusout", () => { paused = false; restart(); });
  root.addEventListener("keydown", e => { if (e.key === "ArrowLeft") go(index - 1, true); if (e.key === "ArrowRight") go(index + 1, true); });
  document.addEventListener("visibilitychange", () => { document.hidden ? clearInterval(timer) : restart(); });

  // 手機左右滑
  let x0 = null, dx = 0, w = 1;
  root.addEventListener("pointerdown", e => { if (e.pointerType === "mouse") return; x0 = e.clientX; dx = 0; w = root.clientWidth; track.style.transition = "none"; clearInterval(timer); });
  root.addEventListener("pointermove", e => { if (x0 == null) return; dx = e.clientX - x0; track.style.transform = `translateX(calc(${-index * 100}% + ${dx}px))`; });
  const end = () => {
    if (x0 == null) return;
    track.style.transition = ""; x0 = null;
    if (Math.abs(dx) > w * 0.15) go(index + (dx < 0 ? 1 : -1), true); else go(index, true);
  };
  root.addEventListener("pointerup", end); root.addEventListener("pointercancel", end);

  go(0); restart();
  root._heroStop = () => clearInterval(timer);
}

// 首頁一載入就先用預設照片啟動（之後若有管理者編輯過的照片，cms.js 會換掉）
const DEFAULT = [
  { image: "slides/slide1.jpg" }, { image: "slides/slide2.jpg" }, { image: "slides/slide3.jpg" }, { image: "slides/slide4.jpg" },
];
const root = document.getElementById("hero");
if (root && !root.dataset.cms) buildSlider(root, DEFAULT);
