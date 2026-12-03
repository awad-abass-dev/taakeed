(function () {
  "use strict";
  var C = window.TAAKEED, $ = function (id) { return document.getElementById(id); };
  var STATUS = { "new": "جديد", confirmed: "مؤكد", shipped: "اتشحن", delivered: "اتسلّم", refused: "رفض", cancelled: "ملغي" };
  var TAGCLS = { "new": "", confirmed: "ok", shipped: "blue", delivered: "ok", refused: "bad", cancelled: "" };
  var session = null, orders = [], filter = "all", mode = "in", riskCache = {};

  /* ---------- session ---------- */
  function saveSession(s) { session = s; if (s) localStorage.setItem("tk_session", JSON.stringify({ a: s.access_token, r: s.refresh_token, e: Date.now() + (s.expires_in || 3600) * 1000 - 60000, m: s.user && s.user.email })); else localStorage.removeItem("tk_session"); }
  function loadSession() { try { var o = JSON.parse(localStorage.getItem("tk_session")); if (o && o.a && o.r) return { access_token: o.a, refresh_token: o.r, exp: o.e, user: { email: o.m } }; } catch (e) {} return null; }
  function authHeaders(extra) { var h = { apikey: C.key, "Content-Type": "application/json" }; if (session) h.Authorization = "Bearer " + session.access_token; for (var k in extra) h[k] = extra[k]; return h; }
  async function authCall(path, body) {
    var r = await fetch(C.url + "/auth/v1/" + path, { method: "POST", headers: { apikey: C.key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(j.msg || j.error_description || j.message || "error");
    return j;
  }
  async function refresh() {
    if (!session) return false;
    try { var j = await authCall("token?grant_type=refresh_token", { refresh_token: session.refresh_token }); saveSession(j); return true; } catch (e) { saveSession(null); return false; }
  }
  async function api(path, opt) {
    opt = opt || {};
    var stored = JSON.parse(localStorage.getItem("tk_session") || "null");
    if (stored && Date.now() > stored.e) { await refresh(); }
    var r = await fetch(C.url + "/rest/v1/" + path, { method: opt.method || "GET", headers: authHeaders(opt.headers), body: opt.body ? JSON.stringify(opt.body) : undefined });
    if (r.status === 401) { if (await refresh()) return api(path, opt); showAuth(); throw new Error("auth"); }
    var t = await r.text(), j = t ? JSON.parse(t) : null;
    if (!r.ok) { var e = new Error((j && j.message) || "error"); e.code = j && j.code; throw e; }
    return j;
  }

  /* ---------- helpers ---------- */
  function normPhone(p) {
    var d = String(p || "").replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 1632; }).replace(/\D/g, "");
    if (d.indexOf("00") === 0) d = d.slice(2);
    if (d.length === 11 && d.indexOf("01") === 0) d = "20" + d.slice(1);
    else if (d.length === 10 && d.charAt(0) === "1") d = "20" + d;
    return d;
  }
  function validPhone(d) { return /^201[0125]\d{8}$/.test(d); }
  async function hashPhone(d) {
    var b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("taakeed:v1:" + d));
    return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }
  function money(n) { return Number(n || 0).toLocaleString("ar-EG", { maximumFractionDigits: 0 }) + " ج"; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function shop() { return localStorage.getItem("tk_shop") || ""; }

  /* ---------- views ---------- */
  function showAuth() { $("auth").classList.remove("hidden"); $("dash").classList.add("hidden"); $("who").classList.add("hidden"); $("logout").classList.add("hidden"); }
  function showDash() {
    $("auth").classList.add("hidden"); $("dash").classList.remove("hidden");
    $("who").textContent = session.user && session.user.email || ""; $("who").classList.remove("hidden"); $("logout").classList.remove("hidden");
    $("shophd").textContent = shop() ? "طلبات " + shop() : "طلباتك";
    loadOrders();
  }
  function setMode(m) {
    mode = m; $("t-in").setAttribute("aria-selected", m === "in"); $("t-up").setAttribute("aria-selected", m === "up");
    $("authbtn").textContent = m === "in" ? "دخول" : "إنشاء حساب"; $("pass").autocomplete = m === "in" ? "current-password" : "new-password"; $("authmsg").textContent = "";
  }
  $("t-in").onclick = function () { setMode("in"); }; $("t-up").onclick = function () { setMode("up"); };
  $("authform").addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var m = $("authmsg"), email = $("email").value.trim(), pass = $("pass").value;
    m.className = "msg err";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { m.textContent = "اكتب بريد إلكتروني صحيح."; return; }
    if (pass.length < 8) { m.textContent = "كلمة السر لازم تكون 8 حروف على الأقل."; return; }
    $("authbtn").disabled = true;
    try {
      var j = await authCall(mode === "in" ? "token?grant_type=password" : "signup", { email: email, password: pass });
      if (!j.access_token) { m.className = "msg ok"; m.textContent = "تم إنشاء الحساب. سجّل دخولك."; setMode("in"); return; }
      if (!j.user) j.user = { email: email };
      saveSession(j); $("pass").value = ""; showDash();
    } catch (e) {
      var t = String(e.message);
      m.textContent = /invalid login/i.test(t) ? "البريد أو كلمة السر غير صحيحة." : /already/i.test(t) ? "البريد ده مسجّل قبل كده. سجّل دخولك." : /rate|seconds/i.test(t) ? "محاولات كتير. جرّب بعد شوية." : "حصلت مشكلة. جرّب تاني.";
    } finally { $("authbtn").disabled = false; }
  });
  $("logout").onclick = function () { saveSession(null); orders = []; showAuth(); };
  $("shopname").onclick = function () { var n = prompt("اسم متجرك (يظهر في رسالة واتساب للعميل):", shop()); if (n !== null) { localStorage.setItem("tk_shop", n.trim().slice(0, 60)); showDash(); } };

  /* ---------- orders ---------- */
  async function loadOrders() {
    try { orders = await api("orders?select=*&order=created_at.desc&limit=500"); } catch (e) { if (e.message !== "auth") $("list").textContent = "تعذّر تحميل الطلبات."; return; }
    render();
  }
  function render() { renderStats(); renderFilters(); renderList(); }
  function renderStats() {
    var now = new Date(), m = orders.filter(function (o) { var d = new Date(o.created_at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
    var del = orders.filter(function (o) { return o.status === "delivered"; }), ref = orders.filter(function (o) { return o.status === "refused"; });
    var profit = 0; del.forEach(function (o) { profit += o.price - o.cost - o.shipping; }); ref.forEach(function (o) { profit -= o.shipping * 2; });
    var closed = del.length + ref.length, rate = closed ? Math.round(ref.length / closed * 100) + "٪" : "-";
    var data = [["طلبات هذا الشهر", m.length + " / 30", ""], ["اتسلّمت", String(del.length), ""], ["نسبة الرفض", rate, ref.length && ref.length / closed > .2 ? "neg" : ""], ["مبيعات اتسلّمت", money(del.reduce(function (s, o) { return s + o.price; }, 0)), ""], ["صافي الربح", money(profit), profit < 0 ? "neg" : "pos"]];
    var box = $("stats"); box.textContent = "";
    data.forEach(function (d) { var s = el("div", "stat " + d[2]); s.appendChild(el("b", "", d[1])); s.appendChild(el("span", "", d[0])); box.appendChild(s); });
  }
  function renderFilters() {
    var f = $("filters"); f.textContent = ""; var keys = ["all"].concat(Object.keys(STATUS));
    keys.forEach(function (k) {
      var n = k === "all" ? orders.length : orders.filter(function (o) { return o.status === k; }).length;
      var b = el("button", "", (k === "all" ? "الكل" : STATUS[k]) + " (" + n + ")"); b.type = "button"; b.setAttribute("aria-pressed", filter === k);
      b.onclick = function () { filter = k; render(); }; f.appendChild(b);
    });
  }
  function waLink(o) {
    var t = "أهلاً " + o.customer_name + (shop() ? "، معاك " + shop() : "") + ".\nطلبك: " + o.items + "\nالمطلوب عند الاستلام: " + o.price + " جنيه.\nلتأكيد الطلب وتجهيز الشحن، رد بكلمة (تأكيد). ولو حابب تعدّل العنوان أو الطلب اكتبلنا.";
    return "https://wa.me/" + normPhone(o.phone) + "?text=" + encodeURIComponent(t);
  }
  function riskBadge(r) {
    if (!r || (!r.refused && !r.delivered)) return null;
    if (r.refused) return { cls: r.refused >= 2 ? "bad" : "warn", txt: "الرقم رفض " + r.refused + " مرة عند " + r.sellers + " بائع" };
    return { cls: "ok", txt: "استلم " + r.delivered + " مرة قبل كده" };
  }
  function renderList() {
    var list = $("list"); list.textContent = "";
    var rows = orders.filter(function (o) { return filter === "all" || o.status === filter; });
    if (!rows.length) { list.appendChild(el("div", "empty", orders.length ? "مفيش طلبات بالحالة دي." : "لسه مفيش طلبات. سجّل أول طلب من النموذج.")); return; }
    rows.forEach(function (o) {
      var c = el("article", "order"), l = el("div"), s = el("div", "side");
      l.appendChild(el("h3", "", o.customer_name));
      var meta = el("div", "meta"); var ph = el("span", "ph", o.phone); meta.appendChild(ph); meta.appendChild(document.createTextNode(" · " + o.items)); l.appendChild(meta);
      if (o.address) l.appendChild(el("div", "meta", o.address));
      s.appendChild(el("div", "amt", money(o.price))); s.appendChild(el("span", "tag " + TAGCLS[o.status], STATUS[o.status]));
      var rk = riskCache[o.phone_hash]; var bd = riskBadge(rk); if (bd && (o.status === "new" || o.status === "confirmed")) { var rb = el("div"); rb.appendChild(el("span", "tag " + bd.cls, bd.txt)); rb.style.marginTop = "6px"; s.appendChild(rb); }
      var a = el("div", "acts");
      var w = el("a", "btn wa sm", "تأكيد على واتساب"); w.href = waLink(o); w.target = "_blank"; w.rel = "noopener"; a.appendChild(w);
      var sel = el("select"); sel.setAttribute("aria-label", "الحالة");
      Object.keys(STATUS).forEach(function (k) { var op = el("option", "", STATUS[k]); op.value = k; if (k === o.status) op.selected = true; sel.appendChild(op); });
      sel.onchange = async function () { try { await api("orders?id=eq." + o.id, { method: "PATCH", body: { status: sel.value }, headers: { Prefer: "return=minimal" } }); o.status = sel.value; render(); } catch (e) { sel.value = o.status; } };
      a.appendChild(sel);
      var d = el("button", "btn danger sm", "حذف"); d.type = "button"; d.onclick = async function () { if (!confirm("تحذف الطلب ده؟")) return; try { await api("orders?id=eq." + o.id, { method: "DELETE", headers: { Prefer: "return=minimal" } }); orders = orders.filter(function (x) { return x.id !== o.id; }); render(); } catch (e) {} }; a.appendChild(d);
      c.appendChild(l); c.appendChild(s); c.appendChild(a); list.appendChild(c);
    });
    lookupRisks(rows);
  }
  var looking = false;
  async function lookupRisks(rows) {
    if (looking) return; looking = true; var changed = false;
    try {
      var todo = rows.filter(function (o) { return (o.status === "new" || o.status === "confirmed") && !(o.phone_hash in riskCache); }).slice(0, 15);
      for (var i = 0; i < todo.length; i++) { riskCache[todo[i].phone_hash] = await fetchRisk(todo[i].phone_hash); changed = true; }
    } catch (e) {} looking = false; if (changed) renderList();
  }
  async function fetchRisk(h) { var r = await api("rpc/phone_risk", { method: "POST", body: { h: h } }); return r && r[0] ? r[0] : { refused: 0, delivered: 0, sellers: 0 }; }

  /* ---------- new order ---------- */
  var rt = null;
  $("o-phone").addEventListener("input", function () {
    clearTimeout(rt); var box = $("risk"); box.className = "risk"; box.textContent = "";
    var d = normPhone(this.value); if (!validPhone(d)) return;
    rt = setTimeout(async function () {
      try {
        var h = await hashPhone(d), r = await fetchRisk(h); riskCache[h] = r;
        var bd = riskBadge(r);
        if (r.refused >= 2) { box.className = "risk show high"; box.textContent = "تنبيه: الرقم ده رفض " + r.refused + " أوردر عند " + r.sellers + " بائع. فكّر في تأكيد مضاعف أو دفع مقدم."; }
        else if (r.refused === 1) { box.className = "risk show mid"; box.textContent = "الرقم رفض أوردر واحد عند بائع تاني. أكّد قبل الشحن."; }
        else if (r.delivered) { box.className = "risk show safe"; box.textContent = "الرقم استلم " + r.delivered + " أوردر قبل كده بدون رفض."; }
        else { box.className = "risk show none"; box.textContent = "مفيش سجل للرقم ده عند بائعين تانيين."; }
        void bd;
      } catch (e) {}
    }, 400);
  });
  $("oform").addEventListener("submit", async function (ev) {
    ev.preventDefault(); var m = $("omsg"); m.className = "msg err"; m.textContent = "";
    var name = $("o-name").value.trim(), d = normPhone($("o-phone").value), items = $("o-items").value.trim(), price = parseFloat($("o-price").value), cost = parseFloat($("o-cost").value || "0"), ship = parseFloat($("o-ship").value || "0");
    if (!name) { m.textContent = "اكتب اسم العميل."; return; }
    if (!validPhone(d)) { m.textContent = "رقم الموبايل لازم يكون رقم مصري صحيح (مثال 01012345678)."; return; }
    if (!items) { m.textContent = "اكتب المنتجات."; return; }
    if (!(price >= 0) || !(cost >= 0) || !(ship >= 0)) { m.textContent = "راجع الأرقام (لازم تكون صفر أو أكتر)."; return; }
    $("osave").disabled = true;
    try {
      var h = await hashPhone(d);
      await api("orders", { method: "POST", body: { customer_name: name, phone: "+" + d, phone_hash: h, address: $("o-addr").value.trim() || null, items: items, price: price, cost: cost, shipping: ship }, headers: { Prefer: "return=minimal" } });
      $("oform").reset(); $("o-cost").value = "0"; $("o-ship").value = "0"; $("risk").className = "risk"; m.className = "msg ok"; m.textContent = "تم حفظ الطلب."; await loadOrders();
    } catch (e) { m.textContent = /free_limit/.test(e.message) ? "وصلت لحد الخطة المجانية (30 طلب هذا الشهر). Pro قريبًا." : e.message === "auth" ? "" : "تعذّر الحفظ. جرّب تاني."; }
    finally { $("osave").disabled = false; }
  });

  $("csv").onclick = function () {
    function q(v) { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
    var rows = [["التاريخ", "العميل", "الموبايل", "العنوان", "المنتجات", "السعر", "تكلفة المنتج", "الشحن", "الحالة"]].concat(orders.map(function (o) { return [o.created_at.slice(0, 10), o.customer_name, o.phone, o.address, o.items, o.price, o.cost, o.shipping, STATUS[o.status]]; }));
    var blob = new Blob(["\ufeff" + rows.map(function (r) { return r.map(q).join(","); }).join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "orders.csv"; document.body.appendChild(a); a.click(); a.remove();
  };

  /* ---------- boot ---------- */
  session = loadSession();
  if (session) { refresh().then(function (ok) { if (ok) { showDash(); } else showAuth(); }); } else showAuth();
})();
