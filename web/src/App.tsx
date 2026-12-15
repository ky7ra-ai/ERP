import { lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { AuthProvider } from '@/auth/AuthProvider'
import { SessionGate } from '@/auth/SessionGate'
import { RequirePermission } from '@/auth/permissions'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { ToastProvider } from '@/components/ui/toast'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

// Halaman dimuat sesuai kebutuhan agar bundel awal tetap kecil.
const KasirPage = lazy(() => import('@/features/hub/KasirPage').then((m) => ({ default: m.KasirPage })))
const StokPage = lazy(() => import('@/features/hub/StokPage').then((m) => ({ default: m.StokPage })))
const LainnyaPage = lazy(() => import('@/features/hub/LainnyaPage').then((m) => ({ default: m.LainnyaPage })))
const AkunPage = lazy(() => import('@/features/hub/AkunPage').then((m) => ({ default: m.AkunPage })))
const UnitsPage = lazy(() => import('@/features/master/UnitsPage').then((m) => ({ default: m.UnitsPage })))
const CategoriesPage = lazy(() => import('@/features/master/CategoriesPage').then((m) => ({ default: m.CategoriesPage })))
const BrandsPage = lazy(() => import('@/features/master/BrandsPage').then((m) => ({ default: m.BrandsPage })))
const WarehousesPage = lazy(() => import('@/features/master/WarehousesPage').then((m) => ({ default: m.WarehousesPage })))
const ProductsPage = lazy(() => import('@/features/products/ProductsPage').then((m) => ({ default: m.ProductsPage })))
const ProductFormPage = lazy(() => import('@/features/products/ProductFormPage').then((m) => ({ default: m.ProductFormPage })))
const StockAvailablePage = lazy(() => import('@/features/stock/StockAvailablePage').then((m) => ({ default: m.StockAvailablePage })))
const StockDocumentPage = lazy(() => import('@/features/stock/StockDocumentPage').then((m) => ({ default: m.StockDocumentPage })))
const StockDocumentDetailPage = lazy(() => import('@/features/stock/StockDocumentDetailPage').then((m) => ({ default: m.StockDocumentDetailPage })))
const StockCardPage = lazy(() => import('@/features/stock/StockCardPage').then((m) => ({ default: m.StockCardPage })))
const MovementsPage = lazy(() => import('@/features/stock/MovementsPage').then((m) => ({ default: m.MovementsPage })))
const StocktakeListPage = lazy(() => import('@/features/stock/StocktakeListPage').then((m) => ({ default: m.StocktakeListPage })))
const StocktakePage = lazy(() => import('@/features/stock/StocktakePage').then((m) => ({ default: m.StocktakePage })))
const PurchaseListPage = lazy(() => import('@/features/purchasing/PurchaseListPage').then((m) => ({ default: m.PurchaseListPage })))
const PurchaseFormPage = lazy(() => import('@/features/purchasing/PurchaseFormPage').then((m) => ({ default: m.PurchaseFormPage })))
const PurchaseDetailPage = lazy(() => import('@/features/purchasing/PurchaseDetailPage').then((m) => ({ default: m.PurchaseDetailPage })))
const PurchaseReturnPage = lazy(() => import('@/features/purchasing/PurchaseReturnPage').then((m) => ({ default: m.PurchaseReturnPage })))
const PayablesPage = lazy(() => import('@/features/purchasing/PayablesPage').then((m) => ({ default: m.PayablesPage })))
const CompanyPage = lazy(() => import('@/features/settings/CompanyPage').then((m) => ({ default: m.CompanyPage })))
const UsersPage = lazy(() => import('@/features/settings/UsersPage').then((m) => ({ default: m.UsersPage })))
const RolesPage = lazy(() => import('@/features/settings/RolesPage').then((m) => ({ default: m.RolesPage })))
const AuditPage = lazy(() => import('@/features/settings/AuditPage').then((m) => ({ default: m.AuditPage })))
const SuppliersPage = lazy(() => import('@/features/master/PartyPage').then((m) => ({ default: m.SuppliersPage })))
const CustomersPage = lazy(() => import('@/features/master/PartyPage').then((m) => ({ default: m.CustomersPage })))

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <BrowserRouter>
            <AuthProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<SessionGate />}>
                  <Route element={<AppLayout />}>
                    <Route index element={<KasirPage />} />
                    <Route path="stok" element={<StokPage />} />
                    <Route
                      path="stok/tersedia"
                      element={
                        <RequirePermission permission="inventory.view">
                          <StockAvailablePage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/masuk"
                      element={
                        <RequirePermission permission="inventory.receive">
                          <StockDocumentPage type="receipt" />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/keluar"
                      element={
                        <RequirePermission permission="inventory.adjust">
                          <StockDocumentPage type="issue" />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/penyesuaian"
                      element={
                        <RequirePermission permission="inventory.adjust">
                          <StockDocumentPage type="adjustment" />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/saldo-awal"
                      element={
                        <RequirePermission permission="inventory.receive">
                          <StockDocumentPage type="opening" />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/riwayat"
                      element={
                        <RequirePermission permission="inventory.stockcard">
                          <MovementsPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/kartu/:productId"
                      element={
                        <RequirePermission permission="inventory.stockcard">
                          <StockCardPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/dokumen/:id"
                      element={
                        <RequirePermission permission="inventory.view">
                          <StockDocumentDetailPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/opname"
                      element={
                        <RequirePermission permission="stocktake.view">
                          <StocktakeListPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="stok/opname/:id"
                      element={
                        <RequirePermission permission="stocktake.view">
                          <StocktakePage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pembelian"
                      element={
                        <RequirePermission permission="purchases.view">
                          <PurchaseListPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pembelian/baru"
                      element={
                        <RequirePermission permission="purchases.post">
                          <PurchaseFormPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pembelian/utang"
                      element={
                        <RequirePermission permission="purchases.view">
                          <PayablesPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pembelian/:id"
                      element={
                        <RequirePermission permission="purchases.view">
                          <PurchaseDetailPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pembelian/:id/retur"
                      element={
                        <RequirePermission permission="purchases.return">
                          <PurchaseReturnPage />
                        </RequirePermission>
                      }
                    />
                    <Route path="lainnya" element={<LainnyaPage />} />
                    <Route path="akun" element={<AkunPage />} />
                    <Route
                      path="produk"
                      element={
                        <RequirePermission permission="products.view">
                          <ProductsPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="produk/baru"
                      element={
                        <RequirePermission permission="products.create">
                          <ProductFormPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="produk/:id"
                      element={
                        <RequirePermission permission="products.view">
                          <ProductFormPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="master/satuan"
                      element={
                        <RequirePermission permission="master.view">
                          <UnitsPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="master/kategori"
                      element={
                        <RequirePermission permission="master.view">
                          <CategoriesPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="master/merek"
                      element={
                        <RequirePermission permission="master.view">
                          <BrandsPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="master/gudang"
                      element={
                        <RequirePermission permission="master.view">
                          <WarehousesPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="master/supplier"
                      element={
                        <RequirePermission permission="suppliers.view">
                          <SuppliersPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="master/pelanggan"
                      element={
                        <RequirePermission permission="customers.view">
                          <CustomersPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pengaturan/perusahaan"
                      element={
                        <RequirePermission permission="settings.view">
                          <CompanyPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pengaturan/pengguna"
                      element={
                        <RequirePermission permission="users.view">
                          <UsersPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pengaturan/role"
                      element={
                        <RequirePermission permission="roles.view">
                          <RolesPage />
                        </RequirePermission>
                      }
                    />
                    <Route
                      path="pengaturan/audit"
                      element={
                        <RequirePermission permission="audit.view">
                          <AuditPage />
                        </RequirePermission>
                      }
                    />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>
                </Route>
              </Routes>
            </AuthProvider>
          </BrowserRouter>
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
