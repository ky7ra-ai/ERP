-- =============================================================================
-- Migration 0011 — Supabase Storage: bucket foto produk (privat)
-- Struktur path wajib:  <company_id>/<product_id>/<nama_file>
-- Dilewati otomatis pada PostgreSQL biasa (uji lokal) yang tidak punya schema storage.
-- =============================================================================
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'schema storage tidak ada — migration storage dilewati (lingkungan uji lokal)';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('product-images', 'product-images', false, 2097152,
          array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update
    set public = false, file_size_limit = 2097152,
        allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

  execute $p$drop policy if exists product_images_read on storage.objects$p$;
  execute $p$drop policy if exists product_images_insert on storage.objects$p$;
  execute $p$drop policy if exists product_images_update on storage.objects$p$;
  execute $p$drop policy if exists product_images_delete on storage.objects$p$;

  execute $p$create policy product_images_read on storage.objects for select to authenticated
    using (bucket_id = 'product-images'
           and (storage.foldername(name))[1] = app.current_company_id()::text
           and app.has_permission('products.view'))$p$;
  execute $p$create policy product_images_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'product-images'
           and (storage.foldername(name))[1] = app.current_company_id()::text
           and app.has_permission('products.update'))$p$;
  execute $p$create policy product_images_update on storage.objects for update to authenticated
    using (bucket_id = 'product-images'
           and (storage.foldername(name))[1] = app.current_company_id()::text
           and app.has_permission('products.update'))$p$;
  execute $p$create policy product_images_delete on storage.objects for delete to authenticated
    using (bucket_id = 'product-images'
           and (storage.foldername(name))[1] = app.current_company_id()::text
           and app.has_permission('products.update'))$p$;
end $$;
