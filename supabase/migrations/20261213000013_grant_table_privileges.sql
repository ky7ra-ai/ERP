-- =============================================================================
-- Migration 0013 — Hak dasar tabel untuk role klien (authenticated)
-- =============================================================================
-- Masalah: migration 0005/0009 hanya MEMPERSEMPIT hak (revoke ... / grant update (kolom)),
-- dengan asumsi authenticated sudah menerima SELECT/INSERT/UPDATE/DELETE dari bawaan Supabase.
-- Di proyek ini asumsi itu tidak terpenuhi: authenticated dan service_role hanya punya sisa
-- TRUNCATE/TRIGGER/REFERENCES, sehingga setiap query REST ditolak 403 (42501) SEBELUM RLS
-- sempat dievaluasi. RLS tetap menjadi lapis pembatas utama; migration ini hanya menyediakan
-- hak dasar yang diperlukan agar policy RLS bisa bekerja, lalu mengulang semua penyempitan.

-- 1) Hak dasar DML untuk klien. TRUNCATE/REFERENCES/TRIGGER tidak pernah dibutuhkan klien
--    (dan TRUNCATE tidak dibatasi RLS), jadi dicabut.
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- 2) Ulangi penyempitan dari desain asli (0005 & 0009).
-- profiles: hanya kolom tertentu yang boleh diubah; tidak ada insert/delete dari klien.
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_path, is_active, default_branch_id) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated;

-- Katalog izin: baca saja.
revoke insert, update, delete on public.permissions from authenticated;

-- Pemberian izin/role: tidak ada update (hanya tambah/hapus).
revoke update on public.role_permissions from authenticated;
revoke update on public.user_roles from authenticated;

-- Penomoran dokumen & idempotency: tertutup untuk klien (hanya fungsi SECURITY DEFINER).
revoke all on public.document_sequences from authenticated;
revoke all on public.idempotency_keys   from authenticated;

-- Notifikasi: klien hanya boleh menandai sudah dibaca.
revoke insert, update on public.notifications from authenticated;
grant update (is_read, read_at) on public.notifications to authenticated;

-- Jejak audit: hanya baca.
revoke insert, update, delete, truncate on public.audit_logs from authenticated;

-- Produk tidak dihapus (diarsipkan); riwayat harga hanya ditulis lewat RPC.
revoke delete on public.products from authenticated;
revoke insert, update, delete on public.product_price_history from authenticated;

-- 3) service_role (sisi server saja; tidak pernah ada di frontend) kembali memiliki hak penuh,
--    sesuai konvensi Supabase. anon tetap tanpa hak (lihat 0005).
grant all on all tables in schema public to service_role;
