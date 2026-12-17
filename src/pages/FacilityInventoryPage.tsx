import { useState } from 'react';
import { Minus, Package, Plus, Trash2 } from 'lucide-react';
import {
  HemaCard,
  SectionHeader,
  StatusBanner,
} from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import type { FacilityConsumableRecord } from '../types/hema.ts';

export function FacilityInventoryPage() {
  const {
    facilityConsumables,
    stripProfiles,
    createFacilityConsumable,
    updateFacilityConsumable,
    removeFacilityConsumable,
  } = useHemaData();

  const [itemName, setItemName] = useState('');
  const [category, setCategory] =
    useState<FacilityConsumableRecord['category']>('reagent_strip');
  const [stripProfileId, setStripProfileId] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [quantityOnHand, setQuantityOnHand] = useState('50');
  const [reorderLevel, setReorderLevel] = useState('15');
  const [unit, setUnit] = useState('strips');
  const [expiryDate, setExpiryDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const created = await createFacilityConsumable({
        itemName: itemName.trim(),
        category,
        stripProfileId: stripProfileId ? Number(stripProfileId) : null,
        lotNumber: lotNumber.trim() || null,
        quantityOnHand: Number(quantityOnHand) || 0,
        reorderLevel: Number(reorderLevel) || 10,
        unit: unit.trim() || 'units',
        expiryDate: expiryDate || null,
      });
      setItemName('');
      setLotNumber('');
      setExpiryDate('');
      setNotice(`Added consumable "${created.itemName}" to stock.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save consumable item.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustQuantity = async (
    item: FacilityConsumableRecord,
    delta: number,
  ) => {
    const next = Math.max(0, item.quantityOnHand + delta);
    try {
      await updateFacilityConsumable(item.id, { quantityOnHand: next });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to adjust stock quantity.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          Consumables &amp; Reagent Stock
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
          Track diagnostic test strips, lancets, cuvettes, swabs, and PPE supplies. Pharmaceutical medications are excluded in Diagnostic Centre scope.
        </p>
      </div>

      {notice && (
        <StatusBanner
          variant="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      )}
      {errorMsg && (
        <StatusBanner
          variant="error"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <HemaCard className="lg:col-span-4 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#005EB8] dark:text-sky-400" />
            <h2 className="font-display text-base font-semibold">
              Add Diagnostic Supply
            </h2>
          </div>

          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Consumable Name *
              </label>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Glucose Biosensor Strips"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(
                      e.target.value as FacilityConsumableRecord['category'],
                    )
                  }
                  className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                >
                  <option value="reagent_strip">Reagent Strip</option>
                  <option value="lancet">Sterile Lancet</option>
                  <option value="cuvette">Optical Cuvette</option>
                  <option value="swab">Alcohol Swab</option>
                  <option value="ppe">Gloves / PPE</option>
                  <option value="other">Other Supply</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Strip Profile
                </label>
                <select
                  value={stripProfileId}
                  onChange={(e) => setStripProfileId(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                >
                  <option value="">Optional</option>
                  {stripProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.stripCode}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Qty</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={quantityOnHand}
                  onChange={(e) => setQuantityOnHand(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Reorder At
                </label>
                <input
                  type="number"
                  min={0}
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Unit</label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Lot Number
                </label>
                <input
                  type="text"
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Expiry Date
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full h-10 px-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[42px] px-4 rounded-lg hn-btn-primary text-xs font-semibold disabled:opacity-50"
            >
              {submitting ? 'Saving Stock...' : 'Add Consumable Stock'}
            </button>
          </form>
        </HemaCard>

        <HemaCard className="lg:col-span-8 p-4 sm:p-5 space-y-3">
          <SectionHeader
            title={`Current Stock Ledger (${facilityConsumables.length})`}
            subtitle="Adjust stock counts after test sessions or deliveries"
          />
          {facilityConsumables.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No diagnostic consumables logged for this centre yet.
            </div>
          ) : (
            <div className="space-y-2">
              {facilityConsumables.map((item) => {
                const low = item.quantityOnHand <= item.reorderLevel;
                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      low
                        ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20'
                        : 'border-[#E2E8F0] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold flex items-center gap-2">
                        <span>{item.itemName}</span>
                        {low && (
                          <span className="text-[11px] font-mono uppercase text-amber-700 dark:text-amber-300">
                            Low Stock
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.category.replace(/_/g, ' ')}
                        {item.lotNumber ? ` · Lot ${item.lotNumber}` : ''}
                        {item.expiryDate ? ` · Exp ${item.expiryDate}` : ''}
                        {` · Reorder <= ${item.reorderLevel}`}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.itemName}`}
                        onClick={() => void handleAdjustQuantity(item, -1)}
                        className="h-8 w-8 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] flex items-center justify-center hover:bg-white dark:hover:bg-white/[0.06]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono text-xs font-bold min-w-[68px] text-center">
                        {item.quantityOnHand} {item.unit}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${item.itemName}`}
                        onClick={() => void handleAdjustQuantity(item, 1)}
                        className="h-8 w-8 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] flex items-center justify-center hover:bg-white dark:hover:bg-white/[0.06]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${item.itemName}`}
                        onClick={() => void removeFacilityConsumable(item.id)}
                        className="h-8 w-8 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] flex items-center justify-center text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </HemaCard>
      </div>
    </div>
  );
}
