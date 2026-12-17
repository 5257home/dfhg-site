// 鳳陽儀隊網站：內容編輯（管理者登入後可直接在頁面上修改）
// 內容存在 Firestore 的 site/{key}；所有人都能讀，只有管理者能寫。
// 還沒編輯過的區塊會顯示網頁原本寫好的內容。
import { db, onUser, configured } from "./auth.js";
import { buildSlider } from "./slider.js";
import {
  doc, getDoc, setDoc, addDoc, collection, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ---------- 每一頁有哪些可編輯區塊 ----------
const VIDEO_LABEL = "影片";
const PAGES = {
  index:        [{ key: "slides", sel: "#hero", type: "slides", label: "首頁輪播照片" },
                 { key: "bulletin", sel: "table.bulletin-table", type: "bulletin", label: "公佈欄" }],
  ContactUs:    [{ key: "contact", sel: ".ContactUs-info", type: "fields", label: "聯絡資訊" }],
  Officers:     [{ key: "officers", sel: ".officer-container", type: "officers", label: "幹部介紹" }],
  HGHistory:    [{ key: "hg-history", sel: ".HGH-info", type: "text", label: "儀隊歷史" }],
  DFHGHistory:  [{ key: "dfhg-history", sel: ".DFHGH-info", type: "text", label: "鳳陽儀隊沿革" }],
  BRD:          [{ key: "videos-BRD", sel: "@iframes", type: "videos", label: "基本槍法" + VIDEO_LABEL }],
  ARD:          [{ key: "videos-ARD", sel: "@iframes", type: "videos", label: "進階槍法" + VIDEO_LABEL }],
  BSD:          [{ key: "videos-BSD", sel: "@iframes", type: "videos", label: "基本刀法" + VIDEO_LABEL }],
  ASD:          [{ key: "videos-ASD", sel: "@iframes", type: "videos", label: "進階刀法" + VIDEO_LABEL }],
  SocialMedia:  [{ key: "cards-media", sel: "@afterTitle", type: "cards", label: "媒體報導" }],
  EventMoments: [{ key: "cards-events", sel: "@afterTitle", type: "cards", label: "活動剪影" }],
  VideoArchives:[{ key: "cards-archives", sel: "@afterTitle", type: "cards", label: "歷年影音" }],
  Download:     [{ key: "downloads", sel: "table.download-table", type: "downloads", label: "資料下載" }],
};

// 各類型的編輯欄位
const SCHEMA = {
  slides:    [{ k: "image", label: "照片（建議橫式，會自動縮成 1600 寬）", kind: "image" }, { k: "caption", label: "照片上的文字（可留空）", kind: "text" },
              { k: "url", label: "點照片要前往的網址（可留空）", kind: "url" }],
  bulletin:  [{ k: "text", label: "內文", kind: "textarea" }, { k: "date", label: "日期", kind: "date" }],
  fields:    [{ k: "label", label: "項目", kind: "text", ph: "例：電話" }, { k: "value", label: "內容", kind: "text", ph: "例：02-29089627" }],
  officers:  [{ k: "photo", label: "照片", kind: "image" }, { k: "name", label: "姓名", kind: "text" }, { k: "role", label: "職務", kind: "text" },
              { k: "duty", label: "執掌", kind: "textarea" }, { k: "ig", label: "IG 帳號", kind: "text", ph: "例：dfhg_1chen（不用加 @）" }],
  videos:    [{ k: "title", label: "標題", kind: "text", ph: "例：前轉" }, { k: "url", label: "YouTube 網址", kind: "url", ph: "貼上 YouTube 或 Shorts 網址" }],
  cards:     [{ k: "image", label: "照片", kind: "image" }, { k: "title", label: "標題", kind: "text" }, { k: "date", label: "日期", kind: "date" },
              { k: "desc", label: "說明", kind: "textarea" }, { k: "url", label: "連結（新聞、相簿或影片網址，可留空）", kind: "url" }],
  downloads: [{ k: "name", label: "檔名／標題", kind: "text" }, { k: "date", label: "上傳日期", kind: "date" },
              { k: "url", label: "檔案", kind: "file", ph: "上傳檔案，或貼上 Google 雲端等連結" }],
};

// ---------- 小工具 ----------
const pageId = (() => {
  const p = location.pathname.replace(/^\/+/, "").replace(/\.html$/, "");
  return p === "" ? "index" : decodeURIComponent(p);
})();
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n[k] = v;
    else n.setAttribute(k, v);
  }
  for (const c of kids) if (c != null && c !== false) n.append(c);
  return n;
}
function safeUrl(u, allowDataImage) {
  u = String(u || "").trim();
  if (!u) return "";
  if (allowDataImage && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(u)) return u;
  if (/^https?:\/\//i.test(u)) return u;
  if (/^cmsfile:[A-Za-z0-9]+$/.test(u)) return u;
  if (/^[A-Za-z0-9_\-./%]+$/.test(u) && !u.startsWith("//")) return u;   // 網站內的檔案，例如 C.png
  return "";
}
function textWithBreaks(parent, text) {
  String(text || "").split("\n").forEach((line, i) => { if (i) parent.append(el("br")); parent.append(line); });
}
function linkify(value) {
  const v = String(value || "").trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return el("a", { href: "mailto:" + v }, v);
  if (/^@[A-Za-z0-9._]+$/.test(v)) return el("a", { href: "https://www.instagram.com/" + v.slice(1) + "/", target: "_blank", rel: "noopener" }, v);
  if (/^https?:\/\//i.test(v)) return el("a", { href: v, target: "_blank", rel: "noopener" }, v);
  if (/^[0-9\-()+ ]{6,}$/.test(v)) return el("a", { href: "tel:" + v.replace(/[^0-9+]/g, "") }, v);
  return document.createTextNode(v);
}
function youtubeId(url) {
  const m = String(url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : "";
}
const isShorts = url => /\/shorts\/|\/embed\//.test(url || "");
const fmtDate = d => String(d || "").replace(/-/g, "/");
const toInputDate = d => String(d || "").trim().replace(/\//g, "-").replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (_, y, m, dd) => `${y}-${m.padStart(2, "0")}-${dd.padStart(2, "0")}`);

function injectStyles() {
  if (document.getElementById("cms-style")) return;
  const s = el("style", { id: "cms-style" });
  s.textContent = `
  .cms-videos{display:flex;flex-wrap:wrap;justify-content:center;gap:18px;margin:10px auto 30px;max-width:1500px}
  .cms-video{width:300px;max-width:92vw;text-align:center;font-family:"Microsoft JhengHei",sans-serif}
  .cms-video iframe{width:100%;aspect-ratio:9/16;border:0;border-radius:8px;background:#000;display:block}
  .cms-video.wide{width:480px}.cms-video.wide iframe{aspect-ratio:16/9}
  .cms-video figcaption{margin-top:6px;font-weight:bold;color:#F26C0D}
  .cms-cards{display:flex;flex-wrap:wrap;justify-content:center;gap:20px;margin:10px auto 30px;max-width:1200px;padding:0 10px}
  .cms-card{width:340px;max-width:100%;background:#fff;border:1px solid #eee;border-radius:10px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.08);font-family:"Microsoft JhengHei",sans-serif;text-align:left}
  .cms-card img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block}
  .cms-card .b{padding:12px 14px}
  .cms-card h3{margin:0 0 4px;color:#F26C0D;font-size:18px}
  .cms-card .d{color:#888;font-size:13px;margin-bottom:6px}
  .cms-card p{margin:6px 0;line-height:1.6}
  .cms-card a.more{color:#F26C0D;font-weight:bold}
  .officer img{object-fit:cover;aspect-ratio:1/1}
  .officer img[src^="data:"]{border-radius:50%}
  .cms-empty{color:#999;text-align:center;font-family:"Microsoft JhengHei",sans-serif;margin:30px}
  body.cms-editing .cms-region{outline:2px dashed #F26C0D;outline-offset:4px;position:relative}
  .cms-edit-btn{display:none}
  body.cms-editing .cms-edit-btn{display:block;margin:10px auto;font:bold 15px "Microsoft JhengHei",sans-serif;background:#F26C0D;color:#fff;border:0;border-radius:4px;padding:8px 18px;cursor:pointer}
  .cms-fab{position:fixed;right:16px;bottom:16px;z-index:9000;font:bold 15px "Microsoft JhengHei",sans-serif;background:#F26C0D;color:#fff;border:0;border-radius:24px;padding:11px 18px;box-shadow:0 3px 12px rgba(0,0,0,.25);cursor:pointer}
  .cms-modal{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9500;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 10px}
  .cms-panel{background:#fff;width:720px;max-width:100%;border-radius:8px;padding:18px;font-family:"Microsoft JhengHei",sans-serif;line-height:1.5}
  .cms-panel h3{margin:0 0 10px;color:#F26C0D}
  .cms-panel .hint{color:#777;font-size:14px;margin:0 0 10px}
  .cms-item{border:1px solid #e3e3e3;border-radius:6px;padding:10px;margin:10px 0;background:#FAFAFA}
  .cms-item .row{display:flex;flex-direction:column;margin:6px 0;font-size:14px;color:#555}
  .cms-item input,.cms-item textarea,.cms-panel textarea.big{font:inherit;font-size:15px;padding:6px 8px;border:1px solid #ccc;border-radius:4px;width:100%;box-sizing:border-box}
  .cms-panel textarea.big{min-height:360px}
  .cms-item .tools{display:flex;gap:6px;justify-content:flex-end}
  .cms-panel button{font:inherit;font-size:14px;cursor:pointer;border:1px solid #F26C0D;background:#fff;color:#F26C0D;border-radius:4px;padding:5px 12px}
  .cms-panel button.primary{background:#F26C0D;color:#fff}
  .cms-panel button.danger{border-color:#c0392b;color:#c0392b}
  .cms-panel .foot{display:flex;gap:8px;justify-content:flex-end;position:sticky;bottom:-18px;background:#fff;padding:12px 0 4px;margin-top:10px;border-top:1px solid #eee}
  .cms-thumb{width:96px;height:96px;object-fit:cover;border-radius:6px;border:1px solid #ddd;display:block;margin:4px 0}
  .cms-filebox{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  .cms-filebox input[type=text]{flex:1;min-width:180px}`;
  document.head.append(s);
}

// ---------- 找出區塊位置 ----------
function locate(r) {
  if (r.sel === "@iframes") {
    const frames = [...document.querySelectorAll("body > iframe, h2.auto-style1 ~ iframe")];
    let box = document.querySelector(".cms-videos");
    if (!box) {
      box = el("div", { class: "cms-videos" });
      const title = document.querySelector("h2.auto-style1");
      (frames[0] || title).insertAdjacentElement(frames[0] ? "beforebegin" : "afterend", box);
      frames.forEach(f => box.append(f));
    }
    return box;
  }
  if (r.sel === "@afterTitle") {
    let box = document.querySelector(".cms-cards");
    if (!box) { box = el("div", { class: "cms-cards" }); document.querySelector("h2.auto-style1").insertAdjacentElement("afterend", box); }
    return box;
  }
  return document.querySelector(r.sel);
}

// ---------- 從網頁原本的內容讀出資料（第一次編輯時用） ----------
async function parse(r, box) {
  switch (r.type) {
    case "bulletin":
      return { items: [...box.querySelectorAll("tr.bulletin-content")].map(tr => ({ text: tr.cells[0].textContent.trim(), date: toInputDate(tr.cells[1]?.textContent) })) };
    case "downloads":
      return { items: [...box.querySelectorAll("tr.download-content")].map(tr => {
        const a = tr.querySelector("a");
        return { name: (a ? a.textContent : tr.cells[0].textContent).trim(), url: a ? a.getAttribute("href") : "", date: toInputDate(tr.cells[1]?.textContent) };
      }) };
    case "fields": {
      const items = []; let cur = null;
      box.childNodes.forEach(n => {
        if (n.nodeName === "STRONG") { cur = { label: n.textContent.replace(/[：:]\s*$/, "").trim(), value: "" }; items.push(cur); }
        else if (n.nodeName !== "BR" && cur) cur.value += n.textContent;
      });
      items.forEach(i => i.value = i.value.trim());
      return { items };
    }
    case "officers":
      return { items: [...box.querySelectorAll(".officer")].map(o => {
        const info = {}; let cur = null;
        o.querySelector(".officer-info").childNodes.forEach(n => {
          if (n.nodeName === "STRONG") { cur = n.textContent.replace(/[：:]\s*$/, "").trim(); info[cur] = ""; }
          else if (n.nodeName !== "BR" && cur) info[cur] += n.textContent;
        });
        const img = o.querySelector("img");
        return { photo: img ? img.getAttribute("src") : "", name: (info["姓名"] || "").trim(), role: (info["職務"] || "").trim(),
                 duty: (info["執掌"] || "").trim(), ig: (info["IG"] || "").trim().replace(/^@/, "") };
      }) };
    case "text":
      return { text: box.innerText.trim() };
    case "videos": {
      const items = [];
      for (const f of box.querySelectorAll("iframe")) {
        let src = f.getAttribute("src") || "", title = f.getAttribute("title") || "";
        if (!/youtube/.test(src)) {
          try {
            const html = await (await fetch(src)).text();
            const d = new DOMParser().parseFromString(html, "text/html").querySelector("iframe[src*='youtube']");
            if (d) { src = d.getAttribute("src"); title = d.getAttribute("title") || title; }
          } catch {}
        }
        const id = youtubeId(src);
        if (id) items.push({ title, url: "https://www.youtube.com/shorts/" + id });
      }
      return { items };
    }
    case "cards":
      return { items: [] };
    case "slides":
      return { items: [1, 2, 3, 4].map(i => ({ image: `slides/slide${i}.jpg`, caption: "", url: "" })) };
  }
}

// ---------- 顯示內容 ----------
function render(r, box, data) {
  const items = data.items || [];
  switch (r.type) {
    case "bulletin":
    case "downloads": {
      const cls = r.type === "bulletin" ? "bulletin-content" : "download-content";
      box.querySelectorAll("tr." + cls).forEach(tr => tr.remove());
      const tbody = box.tBodies[0] || box;
      for (const it of items) {
        let first;
        if (r.type === "bulletin") first = el("td", {}, ...lines(it.text));
        else {
          const href = safeUrl(it.url);
          const a = el("a", { href: href.startsWith("cmsfile:") ? "#" : href || "#", "data-file": href.startsWith("cmsfile:") ? href.slice(8) : null,
                              target: /^https?:/.test(href) ? "_blank" : null, rel: "noopener" }, it.name || "（未命名）");
          if (a.dataset.file) a.onclick = e => { e.preventDefault(); downloadCmsFile(a.dataset.file, it.name); };
          first = el("td", {}, a);
        }
        tbody.append(el("tr", { class: cls }, first, el("td", {}, fmtDate(it.date))));
      }
      break;
    }
    case "fields":
      box.replaceChildren();
      items.forEach((it, i) => { if (i) box.append(el("br")); box.append(el("strong", {}, (it.label || "") + "："), linkify(it.value)); });
      break;
    case "officers":
      box.replaceChildren(...items.map(it => {
        const info = el("div", { class: "officer-info" },
          el("strong", {}, "姓名："), it.name || "", el("br"),
          el("strong", {}, "職務："), it.role || "", el("br"),
          el("strong", {}, "執掌："), it.duty || "");
        const ig = String(it.ig || "").trim().replace(/^@/, "");
        if (ig) info.append(el("br"), el("strong", {}, "IG："), el("a", { href: "https://www.instagram.com/" + encodeURIComponent(ig) + "/", target: "_blank", rel: "noopener" }, "@" + ig));
        let photo = null;
        if (it.photo) { photo = el("img", { alt: it.name || "" }); resolveImg(photo, it.photo); }
        return el("div", { class: "officer" }, photo, info);
      }));
      break;
    case "text":
      box.replaceChildren(); textWithBreaks(box, data.text);
      break;
    case "slides":
      box.dataset.cms = "1";
      buildSlider(box, items.filter(it => it.image).map(it => ({ ...it, url: safeUrl(it.url) })), resolveImg);
      break;
    case "videos":
      box.replaceChildren(...items.map(it => {
        const id = youtubeId(it.url);
        if (!id) return null;
        return el("figure", { class: "cms-video" + (isShorts(it.url) ? "" : " wide"), style: "margin:0" },
          el("iframe", { src: "https://www.youtube.com/embed/" + id, title: it.title || "", loading: "lazy",
                         allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
                         referrerpolicy: "strict-origin-when-cross-origin", allowfullscreen: "" }),
          el("figcaption", {}, it.title || ""));
      }).filter(Boolean));
      if (!box.children.length) box.append(el("p", { class: "cms-empty" }, "目前還沒有影片。"));
      break;
    case "cards":
      box.replaceChildren(...items.map(it => {
        const url = safeUrl(it.url);
        let img = null;
        if (it.image) { img = el("img", { alt: it.title || "", loading: "lazy" }); resolveImg(img, it.image); if (url) img = el("a", { href: url, target: "_blank", rel: "noopener" }, img); }
        return el("article", { class: "cms-card" },
          img,
          el("div", { class: "b" },
            el("h3", {}, it.title || ""),
            it.date ? el("div", { class: "d" }, fmtDate(it.date)) : null,
            it.desc ? el("p", {}, ...lines(it.desc)) : null,
            url ? el("a", { class: "more", href: url, target: "_blank", rel: "noopener" }, "查看更多 →") : null));
      }));
      if (!items.length) box.append(el("p", { class: "cms-empty" }, "目前還沒有內容。"));
      break;
  }
}
function lines(text) { const f = document.createDocumentFragment(); textWithBreaks(f, text); return [f]; }

// ---------- 上傳的照片與檔案（存在 Firestore 的 files，每個 700KB 以內） ----------
const fileCache = new Map();
function loadFile(id) {
  if (!fileCache.has(id)) fileCache.set(id, getDoc(doc(db, "files", id)).then(s => s.exists() ? s.data() : null).catch(() => null));
  return fileCache.get(id);
}
function resolveImg(img, src) {
  const u = safeUrl(src, true);
  if (u.startsWith("cmsfile:")) loadFile(u.slice(8)).then(f => { if (f && /^data:image\//.test(f.data)) img.src = f.data; });
  else if (u) img.src = u;
}
async function uploadImage(dataUrl) {
  const ref = await addDoc(collection(db, "files"), { name: "image.jpg", mime: "image/jpeg", size: Math.round(dataUrl.length * 0.75),
    data: dataUrl, updatedAt: serverTimestamp(), updatedBy: me.email });
  fileCache.set(ref.id, Promise.resolve({ data: dataUrl }));
  return "cmsfile:" + ref.id;
}
async function downloadCmsFile(id, name) {
  try {
    const f = await loadFile(id);
    if (!f) { alert("找不到這個檔案。"); return; }
    const a = el("a", { href: f.data, download: f.name || name || "file" });
    document.body.append(a); a.click(); a.remove();
  } catch (e) { alert("下載失敗：" + (e.code || e.message)); }
}
const readAsDataURL = file => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(file); });
async function resizeImage(file, max = 640, square = false) {
  const url = await readAsDataURL(file);
  const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; sw = sh = s; }   // 從中間裁成正方形
  const r = Math.min(1, max / Math.max(sw, sh));
  const c = el("canvas"); c.width = Math.round(sw * r); c.height = Math.round(sh * r);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

// ---------- 編輯視窗 ----------
let me = null;
function openEditor(r, box, current) {
  const data = JSON.parse(JSON.stringify(current));
  const modal = el("div", { class: "cms-modal" });
  const panel = el("div", { class: "cms-panel" });
  modal.append(panel);
  const close = () => { modal.remove(); document.body.style.overflow = ""; };
  panel.append(el("h3", {}, "編輯：" + r.label));

  let collect;
  if (r.type === "text") {
    panel.append(el("p", { class: "hint" }, "直接修改文字，按 Enter 換行。"));
    const ta = el("textarea", { class: "big" }); ta.value = data.text || "";
    panel.append(ta);
    collect = () => ({ text: ta.value.replace(/\s+$/, "") });
  } else {
    const hints = {
      bulletin: "最新的公告請放最上面（可用 ↑ ↓ 調整順序）。",
      videos: "貼上 YouTube 影片或 Shorts 的網址即可，例如 https://youtube.com/shorts/xxxx。",
      officers: "照片會自動縮小。換屆時直接修改或新增、刪除幹部。",
      downloads: "可直接上傳檔案（每個 700KB 以內），較大的檔案請放 Google 雲端硬碟後貼上分享連結。",
      cards: "照片會自動縮小。連結可放新聞網址、相簿或影片網址。",
      slides: "建議用橫式照片（約 8:3 比例），會自動縮小。用 ↑ ↓ 調整播放順序。",
      fields: "例如：項目「電話」、內容「02-29089627」。信箱、網址、@IG 帳號會自動變成連結。",
    };
    panel.append(el("p", { class: "hint" }, hints[r.type] || ""));
    const list = el("div");
    const rows = [];
    const schema = SCHEMA[r.type];
    const addRow = (item, atTop) => {
      const box2 = el("div", { class: "cms-item" });
      const inputs = {};
      for (const f of schema) {
        const row = el("label", { class: "row" }, f.label);
        if (f.kind === "textarea") { const t = el("textarea", { rows: "3", placeholder: f.ph || "" }); t.value = item[f.k] || ""; inputs[f.k] = () => t.value.trim(); row.append(t); }
        else if (f.kind === "image") {
          let val = item[f.k] || "";
          const thumb = el("img", { class: "cms-thumb", alt: "" }); if (val) resolveImg(thumb, val); else thumb.style.display = "none";
          const pick = el("input", { type: "file", accept: "image/*" });
          pick.onchange = async () => {
            const file = pick.files[0]; if (!file) return;
            const maxSide = r.type === "officers" ? 400 : r.type === "slides" ? 1600 : 1000;
            try {
              const data = await resizeImage(file, maxSide, r.type === "officers");
              thumb.src = data; thumb.style.display = ""; pick.disabled = true;
              val = await uploadImage(data);
            } catch (e) { alert("照片上傳失敗：" + (e.code || e.message || "無法讀取這張圖片")); }
            finally { pick.disabled = false; }
          };
          const clear = el("button", { type: "button", class: "danger" }, "移除照片");
          clear.onclick = () => { val = ""; thumb.style.display = "none"; pick.value = ""; };
          inputs[f.k] = () => val;
          row.append(thumb, el("div", { class: "cms-filebox" }, pick, clear));
        } else if (f.kind === "file") {
          const t = el("input", { type: "text", placeholder: f.ph || "" }); t.value = item[f.k] || "";
          const pick = el("input", { type: "file" });
          const status = el("span", { class: "hint" }, t.value.startsWith("cmsfile:") ? "（已上傳的檔案）" : "");
          pick.onchange = async () => {
            const file = pick.files[0]; if (!file) return;
            if (file.size > 700 * 1024) { alert("檔案超過 700KB，請放到 Google 雲端硬碟後貼上分享連結。"); pick.value = ""; return; }
            status.textContent = "上傳中…";
            try {
              const ref = await addDoc(collection(db, "files"), { name: file.name, mime: file.type || "application/octet-stream", size: file.size,
                data: await readAsDataURL(file), updatedAt: serverTimestamp(), updatedBy: me.email });
              t.value = "cmsfile:" + ref.id; status.textContent = "已上傳：" + file.name;
              const nameInput = box2.querySelector("input[data-k=name]");
              if (nameInput && !nameInput.value) nameInput.value = file.name;
            } catch (e) { status.textContent = ""; alert("上傳失敗：" + (e.code || e.message)); }
          };
          inputs[f.k] = () => t.value.trim();
          row.append(el("div", { class: "cms-filebox" }, t, pick), status);
        } else {
          const t = el("input", { type: f.kind === "date" ? "date" : f.kind === "url" ? "url" : "text", placeholder: f.ph || "", "data-k": f.k });
          t.value = f.kind === "date" ? toInputDate(item[f.k]) : (item[f.k] || "");
          inputs[f.k] = () => t.value.trim(); row.append(t);
        }
        box2.append(row);
      }
      const entry = { box: box2, get: () => Object.fromEntries(schema.map(f => [f.k, inputs[f.k]()])) };
      const up = el("button", { type: "button" }, "↑"), down = el("button", { type: "button" }, "↓"), del = el("button", { type: "button", class: "danger" }, "刪除");
      up.onclick = () => { const i = rows.indexOf(entry); if (i > 0) { rows.splice(i, 1); rows.splice(i - 1, 0, entry); redraw(); } };
      down.onclick = () => { const i = rows.indexOf(entry); if (i < rows.length - 1) { rows.splice(i, 1); rows.splice(i + 1, 0, entry); redraw(); } };
      del.onclick = () => { if (confirm("刪除這一筆？")) { rows.splice(rows.indexOf(entry), 1); redraw(); } };
      box2.append(el("div", { class: "tools" }, up, down, del));
      atTop ? rows.unshift(entry) : rows.push(entry);
    };
    const redraw = () => list.replaceChildren(...rows.map(x => x.box));
    (data.items || []).forEach(it => addRow(it));
    const addBtn = el("button", { type: "button" }, "＋ 新增一筆");
    addBtn.onclick = () => { addRow({}, r.type === "bulletin" || r.type === "cards"); redraw(); list.firstChild?.scrollIntoView?.({ block: "nearest" }); };
    redraw();
    panel.append(addBtn, list);
    collect = () => ({ items: rows.map(x => x.get()).filter(it => Object.values(it).some(v => v)) });
  }

  const cancel = el("button", { type: "button" }, "取消");
  const save = el("button", { type: "button", class: "primary" }, "儲存並發布");
  cancel.onclick = () => { if (confirm("放棄這次的修改？")) close(); };
  save.onclick = async () => {
    const next = collect();
    if (r.type === "videos" && next.items.some(it => !youtubeId(it.url))) { alert("有影片網址無法辨識，請確認是 YouTube 網址。"); return; }
    if (r.type === "slides" && !next.items.some(it => it.image)) { alert("輪播至少要有一張照片。"); return; }
    if (JSON.stringify(next).length > 900000) { alert("內容太大（多半是照片太多），請減少照片數量。"); return; }
    save.disabled = true; save.textContent = "儲存中…";
    try {
      await setDoc(doc(db, "site", r.key), { type: r.type, data: next, updatedAt: serverTimestamp(), updatedBy: me.email });
      cache[r.key] = next; render(r, box, next); close();
    } catch (e) { alert("儲存失敗：" + (e.code || e.message)); save.disabled = false; save.textContent = "儲存並發布"; }
  };
  panel.append(el("div", { class: "foot" }, cancel, save));
  document.body.append(modal); document.body.style.overflow = "hidden";
}

// ---------- 啟動 ----------
const cache = {};
async function start() {
  const regions = PAGES[pageId];
  if (!regions || !configured) return;
  injectStyles();
  const found = regions.map(r => ({ r, box: locate(r) })).filter(x => x.box);
  found.forEach(({ box }) => box.classList.add("cms-region"));
  // 讀取已編輯過的內容
  await Promise.all(found.map(async ({ r, box }) => {
    try {
      const s = await getDoc(doc(db, "site", r.key));
      if (s.exists()) { cache[r.key] = s.data().data; render(r, box, cache[r.key]); }
      else if (r.type === "videos") { /* 保留原本的影片 */ }
      else if (r.type === "cards") render(r, box, { items: [] });
    } catch (e) { console.warn("cms load", r.key, e.code || e); if (r.type === "cards") render(r, box, { items: [] }); }
  }));
  // 管理者才看得到編輯按鈕
  onUser(async user => {
    document.querySelector(".cms-fab")?.remove();
    document.querySelectorAll(".cms-edit-btn").forEach(b => b.remove());
    document.body.classList.remove("cms-editing");
    me = null;
    if (!user) return;
    const email = (user.email || "").toLowerCase();
    try { if (!(await getDoc(doc(db, "admins", email))).exists()) return; } catch { return; }
    me = { email };
    for (const { r, box } of found) {
      const b = el("button", { type: "button", class: "cms-edit-btn" }, "✏️ 編輯「" + r.label + "」");
      b.onclick = async () => {
        b.disabled = true;
        try { openEditor(r, box, cache[r.key] || await parse(r, box)); } finally { b.disabled = false; }
      };
      (box.tagName === "TABLE" ? box : box).insertAdjacentElement("beforebegin", b);
    }
    const fab = el("button", { type: "button", class: "cms-fab" }, "✏️ 編輯這一頁");
    fab.onclick = () => {
      const on = document.body.classList.toggle("cms-editing");
      fab.textContent = on ? "✓ 完成編輯" : "✏️ 編輯這一頁";
      if (on) document.querySelector(".cms-edit-btn")?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    document.body.append(fab);
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
