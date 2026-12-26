#!/bin/sh
# Tạo sẵn CSS Tailwind và ghi vào index.html (khối <style id="tw-css">), để web không phải tự tính CSS mỗi lần mở.
# Chạy lại sau khi thêm / đổi class Tailwind hoặc sửa khối <style type="text/tailwindcss">:  sh tools/build-css.sh
# Chỉ kiểm tra đã chạy chưa, không ghi file:  sh tools/build-css.sh --check
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/x.js" <<'JS'
const fs=require('fs'),[,,step,dir,check]=process.argv, html=fs.readFileSync('index.html','utf8');
const re=/<style id="tw-css">[\s\S]*?<\/style>/, src=/<style type="text\/tailwindcss">([\s\S]*?)<\/style>/.exec(html);
if(!src||!re.test(html)) throw new Error('Không thấy khối Tailwind trong index.html');
if(step==='in'){ fs.writeFileSync(dir+'/page.html',html.replace(re,'').replace(src[0],'')); fs.writeFileSync(dir+'/in.css','@tailwind base;@tailwind components;@tailwind utilities;'+src[1]); }
else{ const out=html.replace(re,()=>'<style id="tw-css">'+fs.readFileSync(dir+'/out.css','utf8').trim()+'</style>');
  if(out===html) console.log('CSS đã đúng, không cần đổi.');
  else if(check){ console.error('CSS chưa cập nhật: chạy sh tools/build-css.sh'); process.exit(1); }
  else{ fs.writeFileSync('index.html',out); console.log('Đã cập nhật CSS trong index.html'); } }
JS
node "$T/x.js" in "$T"
npx --yes tailwindcss@3.4.17 -i "$T/in.css" -o "$T/out.css" --content "$T/page.html" --minify
node "$T/x.js" out "$T" $([ "$1" = --check ] && echo check)
