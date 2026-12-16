const ALLOWED_ORIGINS = [
  "https://thaomy2002.github.io",
  "https://thaomy-cash-preview.vercel.app",
];

let cachedToken = "";
let cachedTokenExpiresAt = 0;

function corsAllowed(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  return /^https:\/\/thaomy-cash-preview-[a-z0-9]+-thaomy512020-3743\.vercel\.app$/i.test(origin);
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function getCassoToken() {
  if (cachedToken && Date.now() < cachedTokenExpiresAt - 60_000) return cachedToken;

  const appId = process.env.CASSO_APP_ID;
  const appSecret = process.env.CASSO_APP_SECRET;
  if (!appId || !appSecret) throw new Error("Máy chủ chưa cấu hình dịch vụ tra cứu tài khoản.");

  const response = await fetch("https://openapi.casso.vn/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    console.error("Casso token error", response.status, data);
    throw new Error("Không kết nối được dịch vụ tra cứu tên tài khoản.");
  }

  cachedToken = data.access_token;
  cachedTokenExpiresAt = Date.now() + 14 * 60 * 1000;
  return cachedToken;
}

module.exports = async function handler(req, res) {
  const origin = req.headers.origin || "";
  if (corsAllowed(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  }

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "POST") return send(res, 405, { message: "Chỉ hỗ trợ POST." });
  if (origin && !corsAllowed(origin)) return send(res, 403, { message: "Nguồn truy cập không được phép." });

  try {
    const auth = String(req.headers.authorization || "");
    const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!idToken) return send(res, 401, { message: "Vui lòng đăng nhập app trước khi tra cứu." });

    const firebaseKey = process.env.FIREBASE_API_KEY;
    if (!firebaseKey) return send(res, 500, { message: "Máy chủ chưa cấu hình xác thực người dùng." });

    const verifyResponse = await fetch(
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(firebaseKey),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    const verified = await verifyResponse.json().catch(() => ({}));
    if (!verifyResponse.ok || !Array.isArray(verified.users) || !verified.users.length) {
      return send(res, 401, { message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Hãy đăng nhập lại." });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const bin = Number(body.bin);
    const accountNumber = String(body.accountNumber || "").trim();
    if (!Number.isInteger(bin) || !/^\d{6}$/.test(String(body.bin || ""))) {
      return send(res, 400, { message: "Mã BIN ngân hàng phải gồm 6 chữ số." });
    }
    if (!/^\d{6,19}$/.test(accountNumber)) {
      return send(res, 400, { message: "Số tài khoản phải gồm 6–19 chữ số để tra cứu." });
    }

    const token = await getCassoToken();
    const lookupResponse = await fetch("https://openapi.casso.vn/paykit/v1/lookup", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
      },
      body: JSON.stringify({ bin, accountNumber }),
    });
    const lookup = await lookupResponse.json().catch(() => ({}));
    if (!lookupResponse.ok) {
      console.error("Casso lookup HTTP error", lookupResponse.status, lookup);
      return send(res, 502, { message: "Dịch vụ tra cứu đang gặp sự cố. Thử lại sau." });
    }

    return send(res, 200, {
      code: String(lookup.code || ""),
      desc: lookup.desc || "",
      accountName: lookup.code === "00" ? (lookup.data?.accountName || "") : "",
    });
  } catch (error) {
    console.error("Account lookup failed", error);
    return send(res, 502, { message: error.message || "Không thể tra cứu tài khoản lúc này." });
  }
};