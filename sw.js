/* Service worker: giúp cài web thành ứng dụng và mở nhanh.
   - Trang chính: luôn hỏi máy chủ, có bản mới mới tải lại (no-cache); mất mạng thì mở bản đã lưu.
   - Biểu tượng, manifest: lấy bản đã lưu cho nhanh, cập nhật ngầm.
   - Không đụng tới Firebase / dữ liệu kế toán (khác tên miền, đi thẳng ra mạng). */
const CACHE='hkd-app-v6';
// Đường dẫn tương đối: chạy được cả ở gốc tên miền (Netlify) lẫn thư mục con (GitHub Pages)
const SHELL=['./','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png','icons/favicon-32.png'];
self.addEventListener('install',e=>{ e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())); });
self.addEventListener('activate',e=>{ e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k!=='hkd-share').map(k=>caches.delete(k)))).then(()=>self.clients.claim())); });
self.addEventListener('fetch',e=>{
  const req=e.request, url=new URL(req.url);
  // Nhận ảnh chia sẻ từ Zalo/Thư viện (Android): cất ảnh vào bộ nhớ đệm rồi mở app để đọc
  if(req.method==='POST'&&url.origin===self.location.origin&&url.searchParams.has('share-target')){
    e.respondWith((async()=>{ try{ const fd=await req.formData(), files=fd.getAll('img').filter(f=>f&&f.size), c=await caches.open('hkd-share');
      await Promise.all(files.map((f,i)=>c.put(new Request('./shared/'+Date.now()+'-'+i),new Response(f,{headers:{'Content-Type':f.type||'image/jpeg'}})))); }catch(err){}
      return Response.redirect(new URL('./?shared=1',self.registration.scope).href,303); })());
    return;
  }
  if(req.method!=='GET'||url.origin!==self.location.origin) return;
  if(req.mode==='navigate'){
    e.respondWith(fetch(req,{cache:'no-cache'}).then(res=>{ const copy=res.clone(); caches.open(CACHE).then(c=>c.put('./',copy)); return res; })
      .catch(()=>caches.match('./').then(r=>r||new Response('Mất mạng – không mở được ứng dụng. Hãy kết nối Internet rồi thử lại.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}}))));
    return;
  }
  e.respondWith(caches.match(req).then(hit=>{
    const net=fetch(req).then(res=>{ if(res.ok){ const copy=res.clone(); caches.open(CACHE).then(c=>c.put(req,copy)); } return res; });
    return hit||net;
  }));
});
