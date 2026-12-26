# Web app kế toán (index.html)

- Toàn bộ app nằm trong `index.html`, mở thẳng trên GitHub Pages, không có bước build khi đưa lên web.
- CSS Tailwind được tạo sẵn trong `<style id="tw-css">`, không sửa tay khối này. Sau khi thêm hay đổi class Tailwind, hoặc sửa khối `<style type="text/tailwindcss">`, phải chạy `sh tools/build-css.sh` rồi commit cùng `index.html`; quên chạy thì class mới không có tác dụng.
- Nếu gộp nhánh bị xung đột ở khối `tw-css`: giữ bên nào cũng được rồi chạy lại lệnh trên.
