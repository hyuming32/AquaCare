import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Wallet } from 'lucide-react';
import type { ExpenseCategory, ExpenseItem, TankProject } from '../types/aquarium';
import { formatCurrency } from '../utils/calculations';

interface FinancePanelProps {
  currentTank: TankProject;
  allTanks: TankProject[];
  tankExpenses: ExpenseItem[];
  allExpenses: ExpenseItem[];
  onAddExpense: (item: ExpenseItem) => void;
  onDeleteExpense: (id: string) => void;
}

const EXP_CATEGORIES: Record<ExpenseCategory, { label: string; color: string }> = {
  hardware: { label: '缸體與硬體設備', color: 'bg-cyan-500' },
  substrate_hardscape: { label: '底砂與造景', color: 'bg-amber-500' },
  livestock: { label: '魚蝦螺活體', color: 'bg-rose-500' },
  plants: { label: '水草植物', color: 'bg-emerald-500' },
  consumables: { label: '飼料／濾棉／試劑耗材', color: 'bg-indigo-500' },
};

export const FinancePanel: React.FC<FinancePanelProps> = ({
  currentTank,
  allTanks,
  tankExpenses,
  allExpenses,
  onAddExpense,
  onDeleteExpense,
}) => {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<ExpenseCategory>('consumables');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');

  const tankTotal = useMemo(
    () => tankExpenses.reduce((sum, e) => sum + e.amount, 0),
    [tankExpenses]
  );
  const grandTotal = useMemo(
    () => allExpenses.reduce((sum, e) => sum + e.amount, 0),
    [allExpenses]
  );

  const byCategory = useMemo(() => {
    const map: Record<ExpenseCategory, number> = {
      hardware: 0,
      substrate_hardscape: 0,
      livestock: 0,
      plants: 0,
      consumables: 0,
    };
    for (const e of tankExpenses) {
      map[e.category] = (map[e.category] || 0) + e.amount;
    }
    return map;
  }, [tankExpenses]);

  const sortedExpenses = [...tankExpenses].sort((a, b) => b.date.localeCompare(a.date));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !amount) return;
    onAddExpense({
      id: `exp-${Date.now()}`,
      tankId: currentTank.id,
      date,
      category,
      title: title.trim(),
      amount: Math.max(0, Number(amount)),
      notes: notes.trim() || undefined,
    });
    setTitle('');
    setAmount('');
    setNotes('');
  };

  return (
    <div className="space-y-5">
      {/* 財務總覽卡片 */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4">
          <div className="text-xs text-emerald-200/80">本缸累計投資</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-300">
            {formatCurrency(tankTotal)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">共 {tankExpenses.length} 筆支出紀錄</div>
        </div>

        <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-4">
          <div className="text-xs text-cyan-200/80">全專案總花費（共 {allTanks.length} 缸）</div>
          <div className="mt-1 text-2xl font-extrabold text-cyan-300">
            {formatCurrency(grandTotal)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">共 {allExpenses.length} 筆紀錄</div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-300">本缸分類占比</div>
          {(Object.keys(EXP_CATEGORIES) as ExpenseCategory[]).map((cat) => {
            const val = byCategory[cat];
            const pct = tankTotal > 0 ? Math.round((val / tankTotal) * 100) : 0;
            if (val === 0) return null;
            return (
              <div key={cat} className="space-y-0.5 text-[11px]">
                <div className="flex justify-between text-slate-300">
                  <span>{EXP_CATEGORIES[cat].label}</span>
                  <span>
                    {formatCurrency(val)} ({pct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full ${EXP_CATEGORIES[cat].color}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 新增一筆花費 */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
          <Wallet className="h-4 w-4 text-emerald-400" />
          記錄一筆新花費
        </div>
        <div className="grid gap-2.5 sm:grid-cols-5 text-xs">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
          >
            {Object.entries(EXP_CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="品項（例：水作鼠魚川砂 2kg）"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="sm:col-span-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={0}
              required
              placeholder="金額"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 font-bold text-slate-950 hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              記帳
            </button>
          </div>
        </div>
      </form>

      {/* 花費明細列表 */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        <div className="border-b border-slate-800 px-4 py-3 text-xs font-semibold text-slate-300">
          本缸花費明細
        </div>
        <div className="divide-y divide-slate-800/80">
          {sortedExpenses.map((exp) => (
            <div
              key={exp.id}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-slate-800/30"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-100">{exp.title}</span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                    {EXP_CATEGORIES[exp.category]?.label}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">{exp.date}</div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-bold text-emerald-300">{formatCurrency(exp.amount)}</span>
                <button
                  type="button"
                  onClick={() => onDeleteExpense(exp.id)}
                  className="rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
