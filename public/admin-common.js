// 內部資料頁共用：權限檢查、名冊讀取、小工具
import { onUser, login, db, configured } from "./auth.js";
import { doc, getDoc, setDoc, getDocs, collection, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";



const withTimeout = (p, ms = 10000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: "timeout" }), ms))]);
const DB_HELP = "連不上資料庫。請到 Firebase 主控台確認：已在 dfhg 專案建立 Firestore Database，並已發布安全規則。";

export const $ = id => document.getElementById(id);

export function setState(text, withLogin) {
  const box = $("state"), panel = $("panel");
  box.hidden = false; panel.hidden = true;
  box.replaceChildren(document.createTextNode(text));
  if (withLogin) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = "用 Google 登入"; b.style.marginLeft = "12px"; b.onclick = login;
    box.appendChild(b);
  }
}

// 確認是管理者後才呼叫 onReady(me)，me = { email, owner }
export function requireAdmin(onReady) {
  if (!configured) { setState("網站尚未完成 Firebase 設定（firebase-config.js），內部資料暫時無法使用。"); return; }
  onUser(async user => {
    if (!user) { setState("這一頁只開放給指定的管理者。請先登入。", true); return; }
    setState("確認權限中…");
    const email = (user.email || "").toLowerCase();
    try {
      const ref = doc(db, "admins", email);
      let snap = await withTimeout(getDoc(ref));
      if (!snap.exists()) {
        try { await withTimeout(setDoc(ref, { owner: true, addedBy: email, addedAt: serverTimestamp() })); snap = await withTimeout(getDoc(ref)); }
        catch (e) { if (e.code === "timeout" || e.code === "unavailable") { setState(DB_HELP); return; } setState(`你的帳號（${email}）沒有查閱權限。需要權限請聯絡儀隊管理者。`); return; }
      }
      $("state").hidden = true; $("panel").hidden = false;
      await onReady({ email, owner: snap.data().owner === true });
    } catch (e) { setState((e.code === "timeout" || e.code === "unavailable") ? DB_HELP : "無法確認權限：" + (e.code || e.message)); }
  });
}

export async function loadRoster() {
  const snap = await getDocs(collection(db, "roster"));
  const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  list.sort((a, b) => (b.cohort || "").localeCompare(a.cohort || "", "zh-Hant", { numeric: true }) || (a.name || "").localeCompare(b.name || "", "zh-Hant"));
  return list;
}

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n[k] = v;
    else if (k === "dataset") Object.assign(n.dataset, v);
    else n.setAttribute(k, v);
  }
  for (const c of kids) if (c != null) n.append(c);   // 字串一律以文字節點加入（不會被當成 HTML）
  return n;
}
export const td = (...kids) => el("td", {}, ...kids);
export const btn = (text, cls, fn) => el("button", { type: "button", class: cls || "", onclick: fn }, text);

export function today() {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function csvCell(v) { v = String(v ?? ""); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }
export function downloadCSV(filename, header, rows) {
  const lines = [header.map(csvCell).join(",")].concat(rows.map(r => r.map(csvCell).join(",")));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const errMsg = e => e.code || e.message;
