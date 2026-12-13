import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDownUp, PlusCircle } from "lucide-react";
import { getApiErrorMessage } from "../api/client";
import { fetchAllPages, inventoryApi, productsApi } from "../api/services";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { EmptyState, ErrorAlert, LoadingSpinner } from "../components/StateViews";
import { useToast } from "../context/ToastContext";
import type { MovementType, Product, StockMovement } from "../types/api";
import { formatDateTime, getMovementBadge } from "../utils/format";

const MOVEMENTS_PAGE_SIZE = 15;

export function InventoryPage() {
  const { showToast } = useToast();

  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [movementsTotal, setMovementsTotal] = useState(0);
  const [movementsOffset, setMovementsOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters for ledger
  const [filterProductId, setFilterProductId] = useState<string>("");
  const [filterMovementType, setFilterMovementType] = useState<string>("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Adjustment / Restock modal
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [movementType, setMovementType] = useState<MovementType>("restock");
  const [quantityChange, setQuantityChange] = useState<string>("10");
  const [referenceId, setReferenceId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const productMap = useMemo(() => {
    const map = new Map<number, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [allProducts, movementPage] = await Promise.all([
        fetchAllPages((limit, off) => productsApi.list({ limit, offset: off })),
        inventoryApi.listMovements({
          product_id: filterProductId ? Number(filterProductId) : null,
          movement_type: filterMovementType ? (filterMovementType as MovementType) : null,
          limit: MOVEMENTS_PAGE_SIZE,
          offset: movementsOffset,
        }),
      ]);
      setProducts(allProducts);
      setMovements(movementPage.items);
      setMovementsTotal(movementPage.total);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load inventory data"));
    } finally {
      setLoading(false);
    }
  }, [filterProductId, filterMovementType, movementsOffset]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const displayedProducts = useMemo(
    () => (lowStockOnly ? products.filter((p) => p.is_low_stock) : products),
    [products, lowStockOnly]
  );

  const openMovementModal = (product?: Product, defaultType: MovementType = "restock") => {
    setSelectedProductId(product ? String(product.id) : (products[0]?.id ? String(products[0].id) : ""));
    setMovementType(defaultType);
    setQuantityChange(defaultType === "adjustment" ? "-1" : "10");
    setReferenceId("");
    setNotes("");
    setFormError(null);
    setModalOpen(true);
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const pid = Number(selectedProductId);
    const qty = Number.parseInt(quantityChange, 10);

    if (!pid) {
      setFormError("Please select a product.");
      return;
    }
    if (Number.isNaN(qty) || qty === 0) {
      setFormError("Quantity change must be a non-zero integer.");
      return;
    }
    if ((movementType === "restock" || movementType === "return") && qty < 0) {
      setFormError(`${movementType} requires a positive quantity change.`);
      return;
    }

    setSaving(true);
    try {
      await inventoryApi.recordMovement({
        product_id: pid,
        movement_type: movementType,
        quantity_change: qty,
        reference_id: referenceId.trim() || null,
        notes: notes.trim() || null,
      });
      showToast("Inventory movement recorded in ledger", "success");
      setModalOpen(false);
      setMovementsOffset(0);
      await loadData();
    } catch (err) {
      setFormError(getApiErrorMessage(err, "Failed to record stock movement"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading inventory & stock ledger..." />;
  if (error) return <ErrorAlert message={error} onRetry={loadData} />;

  return (
    <div className="space-y-8">
      {/* Stock Levels Section */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Current Stock Levels</h2>
            <p className="text-sm text-slate-500">
              Monitor inventory counts and restock or adjust individual SKUs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Low Stock Only
            </label>
            <button
              type="button"
              disabled={products.length === 0}
              onClick={() => openMovementModal(undefined, "restock")}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              <PlusCircle className="h-4 w-4" />
              Record Stock Movement
            </button>
          </div>
        </div>

        {displayedProducts.length === 0 ? (
          <EmptyState
            title="No matching stock items"
            description="No products match the current stock filter."
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">SKU</th>
                    <th className="px-5 py-3.5">Product</th>
                    <th className="px-5 py-3.5 text-right">In Stock</th>
                    <th className="px-5 py-3.5 text-right">Reorder Level</th>
                    <th className="px-5 py-3.5">Health</th>
                    <th className="px-5 py-3.5 text-right">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-700">
                        {p.sku}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{p.name}</td>
                      <td className="px-5 py-3.5 text-right font-bold text-slate-900">
                        {p.stock_quantity}
                      </td>
                      <td className="px-5 py-3.5 text-right text-slate-500">{p.reorder_level}</td>
                      <td className="px-5 py-3.5">
                        {p.is_low_stock ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                            <AlertTriangle className="h-3 w-3" />
                            Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            Healthy
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openMovementModal(p, "restock")}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            + Restock
                          </button>
                          <button
                            type="button"
                            onClick={() => openMovementModal(p, "adjustment")}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <ArrowDownUp className="h-3 w-3" />
                            Adjust
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Stock Movement Ledger Section */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Stock Movement Audit Ledger</h2>
            <p className="text-sm text-slate-500">
              Immutable log of restocks, order deductions, cancellations, returns, and adjustments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={filterProductId}
              onChange={(e) => {
                setFilterProductId(e.target.value);
                setMovementsOffset(0);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
            >
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>

            <select
              value={filterMovementType}
              onChange={(e) => {
                setFilterMovementType(e.target.value);
                setMovementsOffset(0);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
            >
              <option value="">All Movement Types</option>
              <option value="restock">Restock</option>
              <option value="sale">Sale</option>
              <option value="cancellation">Cancellation</option>
              <option value="adjustment">Adjustment</option>
              <option value="return">Return</option>
            </select>
          </div>
        </div>

        {movements.length === 0 ? (
          <EmptyState
            title="No stock movements recorded"
            description="Stock movements appear automatically when products are created, restocked, adjusted, or ordered."
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Date</th>
                    <th className="px-5 py-3.5">Product</th>
                    <th className="px-5 py-3.5">Type</th>
                    <th className="px-5 py-3.5 text-right">Change</th>
                    <th className="px-5 py-3.5 text-right">Before → After</th>
                    <th className="px-5 py-3.5">Reference</th>
                    <th className="px-5 py-3.5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.map((m) => {
                    const prod = productMap.get(m.product_id);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/80">
                        <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                          {formatDateTime(m.created_at)}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="font-medium text-slate-900">
                            {prod ? prod.name : `Product #${m.product_id}`}
                          </span>
                          {prod && (
                            <span className="ml-2 font-mono text-xs text-slate-500">{prod.sku}</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${getMovementBadge(m.movement_type)}`}
                          >
                            {m.movement_type}
                          </span>
                        </td>
                        <td
                          className={`px-5 py-3.5 text-right font-mono font-semibold ${
                            m.quantity_change > 0 ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-600">
                          {m.stock_before} → <span className="font-semibold text-slate-900">{m.stock_after}</span>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                          {m.reference_id || "—"}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">{m.notes || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              total={movementsTotal}
              limit={MOVEMENTS_PAGE_SIZE}
              offset={movementsOffset}
              onPageChange={setMovementsOffset}
            />
          </div>
        )}
      </section>

      {/* Record Stock Movement Modal */}
      <Modal
        open={modalOpen}
        title="Record Stock Movement"
        subtitle="Update product stock quantity with an immutable audit trail entry."
        onClose={() => setModalOpen(false)}
      >
        {formError && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
            {formError}
          </div>
        )}
        <form onSubmit={handleRecordMovement} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">Product *</label>
            <select
              required
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} (Current: {p.stock_quantity})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">Movement Type *</label>
              <select
                value={movementType}
                onChange={(e) => {
                  const nextType = e.target.value as MovementType;
                  setMovementType(nextType);
                  if ((nextType === "restock" || nextType === "return") && Number(quantityChange) < 0) {
                    setQuantityChange(String(Math.abs(Number(quantityChange))));
                  }
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="restock">Restock (+)</option>
                <option value="adjustment">Adjustment (+/-)</option>
                <option value="return">Return (+)</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Quantity Change *</label>
              <input
                type="number"
                required
                step="1"
                value={quantityChange}
                onChange={(e) => setQuantityChange(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <p className="mt-1 text-xs text-slate-500">
                Use positive numbers to add stock, negative to deduct.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Reference ID</label>
            <input
              type="text"
              maxLength={100}
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              placeholder="e.g. PO-2026-001"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Notes</label>
            <input
              type="text"
              maxLength={255}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Supplier delivery or damaged stock write-off"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Recording..." : "Save Movement"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
