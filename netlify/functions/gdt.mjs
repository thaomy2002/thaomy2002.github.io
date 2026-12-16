// Cầu nối tới cổng hoadondientu.gdt.gov.vn cho mục "Hóa đơn đầu vào từ cổng thuế".
// Trình duyệt không gọi thẳng cổng được (CORS), nên app gọi qua hàm này.
// Hàm KHÔNG lưu và KHÔNG ghi log MST, mật khẩu, token, cookie hay captcha.
// Captcha do người dùng tự đọc và gõ; hàm không tự giải captcha.
const BASE = "https://hoadondientu.gdt.gov.vn";
const ORIGINS = [/^https:\/\/thaomy1208\.netlify\.app$/, /^https:\/\/[a-z0-9-]+--thaomy1208\.netlify\.app$/, /^https:\/\/thaomy2002\.github\.io$/];
const ACTION_LIST = encodeURIComponent("Tìm kiếm (hóa đơn mua vào)");

const json = (status, body, origin) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...(origin ? { "access-control-allow-origin": origin, vary: "Origin" } : {}) },
});
const baseHeaders = (endPoint) => ({
  accept: "application/json, text/plain, */*",
  "end-point": endPoint,
  origin: BASE,
  referer: BASE + "/",
  "request-id": crypto.randomUUID(),
});
const cookieOf = (res) => {
  const all = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
  return all.map((c) => c.split(";")[0].trim()).filter(Boolean).join("; ");
};
const str = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const isDate = (v) => /^\d{2}\/\d{2}\/\d{4}$/.test(v || "");
const upstreamStatus = (r) => r.status === 429 ? 429 : (r.status === 401 || r.status === 403 ? 401 : 502);
const upstreamFailure = async (r, fallback, origin) => {
  const error = (await errorText(r)) || fallback;
  const body = { error };
  if (r.status === 429) body.retryAfterSeconds = Math.max(60, Math.min(1800, Number(r.headers.get("retry-after")) || 600));
  return json(upstreamStatus(r), body, origin);
};

async function call(url, init) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 25000);
  try {
    return await fetch(url, { ...init, signal: ctl.signal, redirect: "manual" });
  } finally {
    clearTimeout(t);
  }
}
async function errorText(res) {
  let t = "";
  try { t = await res.text(); } catch (_) {}
  try { const j = JSON.parse(t); t = j.message || j.error || j.detail || t; } catch (_) {}
  return String(t || "").slice(0, 300);
}

export default async (req) => {
  const origin = req.headers.get("origin") || "";
  const okOrigin = ORIGINS.some((r) => r.test(origin)) ? origin : "";
  if (req.method === "OPTIONS") {
    return new Response(null, { status: okOrigin ? 204 : 403, headers: okOrigin ? { "access-control-allow-origin": okOrigin, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "600" } : {} });
  }
  if (req.method !== "POST") return json(405, { error: "Chỉ nhận POST" }, okOrigin);
  if (origin && !okOrigin) return json(403, { error: "Không được phép" });
  let b;
  try { b = await req.json(); } catch (_) { return json(400, { error: "Yêu cầu không hợp lệ" }, okOrigin); }
  const src = b.src === "sco" ? "sco-query" : "query";

  try {
    if (b.action === "captcha") {
      const r = await call(BASE + "/api/captcha", { headers: baseHeaders("/") });
      if (!r.ok) return upstreamFailure(r, "Cổng thuế không trả mã captcha (" + r.status + ")", okOrigin);
      const j = await r.json();
      return json(200, { key: j.key, svg: j.content, cookie: cookieOf(r) }, okOrigin);
    }

    if (b.action === "login") {
      const r = await call(BASE + "/api/security-taxpayer/authenticate", {
        method: "POST",
        headers: { ...baseHeaders("/"), "content-type": "application/json", ...(b.cookie ? { cookie: str(b.cookie, 4000) } : {}) },
        body: JSON.stringify({ username: str(b.username, 20), password: str(b.password, 100), cvalue: str(b.cvalue, 20), ckey: str(b.ckey, 200) }),
      });
      const text = await r.text();
      let j = {};
      try { j = JSON.parse(text); } catch (_) {}
      if (r.ok && j.token) return json(200, { token: j.token }, okOrigin);
      const loginError = String(j.message || j.error || text || "Đăng nhập không thành công").slice(0, 300);
      if (r.status === 429) return json(429, { error: loginError, retryAfterSeconds: Math.max(60, Math.min(1800, Number(r.headers.get("retry-after")) || 600)) }, okOrigin);
      return json(401, { error: loginError }, okOrigin);
    }

    // Tra tình trạng một hóa đơn bất kỳ (trang tra cứu công khai của cổng, không cần đăng nhập; người dùng tự gõ captcha)
    if (b.action === "guest") {
      if (!b.ckey || !b.cvalue) return json(400, { error: "Thiếu captcha" }, okOrigin);
      const q = new URLSearchParams({ khmshdon: str(String(b.khmshdon ?? ""), 5), khhdon: str(b.khhdon, 20), shdon: str(String(b.shdon ?? ""), 20), nbmst: str(b.nbmst, 20), tgtttbso: str(String(b.tgtttbso ?? ""), 20), cvalue: str(b.cvalue, 20), ckey: str(b.ckey, 200) });
      const r = await call(`${BASE}/api/query/guest-invoices?${q}`, { headers: { ...baseHeaders("/tra-cuu/tra-cuu-hoa-don"), ...(b.cookie ? { cookie: str(b.cookie, 4000) } : {}) } });
      const text = await r.text();
      let j = null;
      try { j = JSON.parse(text); } catch (_) {}
      if (!r.ok) {
        const message = String((j && (j.message || j.error)) || text || "Cổng thuế báo lỗi " + r.status).slice(0, 300);
        if (r.status === 429) return json(429, { error: message, retryAfterSeconds: Math.max(60, Math.min(1800, Number(r.headers.get("retry-after")) || 600)) }, okOrigin);
        return json(r.status === 404 ? 404 : 502, { error: message }, okOrigin);
      }
      return json(200, { result: j }, okOrigin);
    }

    const token = str(b.token, 4000);
    if (!token) return json(401, { error: "Chưa đăng nhập cổng thuế" }, okOrigin);
    const auth = { ...baseHeaders("/tra-cuu/tra-cuu-hoa-don"), authorization: "Bearer " + token, "accept-language": "vi" };

    if (b.action === "list") {
      if (!isDate(b.from) || !isDate(b.to)) return json(400, { error: "Ngày không hợp lệ" }, okOrigin);
      const q = new URLSearchParams({ sort: "tdlap:desc", size: "50", search: `tdlap=ge=${b.from}T00:00:00;tdlap=le=${b.to}T23:59:59` + ([5, 6, 8].includes(+b.ttxly) ? `;ttxly==${+b.ttxly}` : "") });
      if (b.state) q.set("state", str(b.state, 2000));
      const headers = { ...auth, action: ACTION_LIST };
      if (src === "sco-query") {
        if (!b.ckey || !b.cvalue) return json(400, { error: "Thiếu captcha" }, okOrigin);
        q.set("ckey", str(b.ckey, 200)); q.set("cvalue", str(b.cvalue, 20));
        if (b.cookie) headers.cookie = str(b.cookie, 4000);
      }
      const r = await call(`${BASE}/api/${src}/invoices/purchase?${q}`, { headers });
      if (!r.ok) return upstreamFailure(r, "Cổng thuế báo lỗi " + r.status, okOrigin);
      const j = await r.json();
      return json(200, { datas: Array.isArray(j.datas) ? j.datas : [], total: j.total || 0, state: j.state || "" }, okOrigin);
    }

    if (b.action === "xml") {
      const q = new URLSearchParams({ nbmst: str(b.nbmst, 20), khmshdon: str(String(b.khmshdon ?? ""), 5), khhdon: str(b.khhdon, 20), shdon: str(String(b.shdon ?? ""), 20) });
      const r = await call(`${BASE}/api/${src}/invoices/export-xml?${q}`, { headers: { ...auth, accept: "application/zip,application/xml,text/xml,*/*" } });
      if (!r.ok) return upstreamFailure(r, "Cổng thuế báo lỗi " + r.status, okOrigin);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 5e6) return json(502, { error: "File XML quá lớn" }, okOrigin);
      return json(200, { type: r.headers.get("content-type") || "", b64: buf.toString("base64") }, okOrigin);
    }

    if (b.action === "detail") {
      const q = new URLSearchParams({ nbmst: str(b.nbmst, 20), khmshdon: str(String(b.khmshdon ?? ""), 5), khhdon: str(b.khhdon, 20), shdon: str(String(b.shdon ?? ""), 20) });
      const r = await call(`${BASE}/api/${src}/invoices/detail?${q}`, { headers: auth });
      if (!r.ok) return upstreamFailure(r, "Cổng thuế báo lỗi " + r.status, okOrigin);
      const text = await r.text();
      if (text.length > 3e6) return json(502, { error: "Dữ liệu hóa đơn quá lớn" }, okOrigin);
      let d;
      try { d = JSON.parse(text); } catch (_) { return json(502, { error: "Cổng thuế trả dữ liệu lạ" }, okOrigin); }
      return json(200, { detail: d }, okOrigin);
    }

    return json(400, { error: "Yêu cầu không hợp lệ" }, okOrigin);
  } catch (e) {
    const msg = e && e.name === "AbortError" ? "Cổng thuế phản hồi quá lâu, hãy thử lại" : "Không kết nối được cổng thuế";
    return json(504, { error: msg }, okOrigin);
  }
};

export const config = { path: "/api/gdt" };
