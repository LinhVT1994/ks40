import React, { useState, useEffect } from 'react';
import { Search, X, Filter, ChevronDown, Loader2 } from 'lucide-react';

type FilterStatus = 'visible' | 'hidden' | 'spam' | 'all';

interface Props {
  search: string;
  onSearchChange: (v: string) => void;
  activeStatus: FilterStatus;
  onStatusChange: (v: FilterStatus) => void;
  activeSort: 'newest' | 'oldest';
  onSortChange: (v: 'newest' | 'oldest') => void;
  counts: { all: number; visible: number; hidden: number; spam: number };
  showFilters: boolean;
  onToggleFilters: () => void;
  isPending?: boolean;
}

const STATUS_LABELS: { key: FilterStatus; label: string }[] = [
  { key: 'all',     label: 'Tất cả'   },
  { key: 'visible', label: 'Hiển thị' },
  { key: 'hidden',  label: 'Đã ẩn'   },
  { key: 'spam',    label: 'Spam'     },
];

export default function CommentFiltersBar({
  search, onSearchChange, activeStatus, onStatusChange, activeSort, onSortChange, counts,
  showFilters, onToggleFilters, isPending,
}: Props) {
  const [inputValue, setInputValue] = useState(search);

  // Sync internal state when search prop changes (e.g. from external clear)
  useEffect(() => {
    setInputValue(search);
  }, [search]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      onSearchChange(inputValue);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-sm">
          {isPending ? (
            <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-primary animate-spin" />
          ) : (
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
          )}
          <input
            value={inputValue}
            onChange={e => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Tìm nội dung... (Enter để tìm)"
            className="ui-control ui-control-search"
          />
          {(inputValue || search) && (
            <button
              type="button"
              onClick={() => {
                setInputValue('');
                onSearchChange('');
              }}
              className="absolute right-1 top-1/2 -translate-y-1/2 ui-icon-btn"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Toggle button — mobile only */}
        <button
          onClick={onToggleFilters}
          className={`ui-btn sm:hidden ${showFilters ? 'text-primary' : ''}`} aria-expanded={showFilters}
        >
          <Filter className="w-4 h-4" /> Lọc nâng cao
          <ChevronDown className={`w-4 h-4 ml-1 transition-transform duration-200 ${showFilters ? 'rotate-180' : ''}`} />
        </button>

        {/* Status + sort — desktop always visible */}
        <div className="hidden sm:flex items-center gap-3 ml-auto">
          <div className="ui-segmented ui-segmented-sm ui-segmented-solid">
            {STATUS_LABELS.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => onStatusChange(key)}
                className={activeStatus === key ? 'is-active' : ''}
              >
                {label}
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center ${
                  activeStatus === key ? 'bg-zinc-100 dark:bg-white/10 text-zinc-600 dark:text-slate-300' : 'bg-zinc-200 dark:bg-white/10 text-zinc-500 dark:text-slate-400'
                }`}>
                  {counts[key]}
                </span>
              </button>
            ))}
          </div>
          <div className="ui-segmented ui-segmented-sm ui-segmented-solid">
            {(['newest', 'oldest'] as const).map(key => (
              <button
                key={key}
                onClick={() => onSortChange(key)}
                className={activeSort === key ? 'is-active' : ''}
              >
                {key === 'newest' ? 'Mới nhất' : 'Cũ nhất'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Expanded filters — mobile only */}
      {showFilters && (
        <div className="sm:hidden p-6 bg-white/60 dark:bg-slate-900/60 backdrop-blur-xl border border-zinc-300/60 dark:border-white/10 rounded-3xl shadow-xl shadow-zinc-200/40 dark:shadow-black/20 animate-in slide-in-from-top-2 fade-in duration-200">
          <div className="flex flex-wrap gap-6">
            <div className="flex min-w-0 max-w-full flex-col items-start gap-2.5">
              <label className="text-[11px] font-bold text-zinc-500 dark:text-slate-300 uppercase tracking-widest">Trạng thái</label>
              <div className="ui-segmented ui-segmented-sm ui-segmented-solid">
                {STATUS_LABELS.map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => onStatusChange(key)}
                    className={activeStatus === key ? 'is-active' : ''}
                  >
                    {label}
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center ${
                      activeStatus === key ? 'bg-zinc-100 dark:bg-white/10 text-zinc-600 dark:text-slate-300' : 'bg-zinc-200 dark:bg-white/10 text-zinc-500 dark:text-slate-400'
                    }`}>
                      {counts[key]}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex min-w-0 max-w-full flex-col items-start gap-2.5">
              <label className="text-[11px] font-bold text-zinc-500 dark:text-slate-300 uppercase tracking-widest">Sắp xếp</label>
              <div className="ui-segmented ui-segmented-sm ui-segmented-solid">
                {(['newest', 'oldest'] as const).map(key => (
                  <button
                    key={key}
                    onClick={() => onSortChange(key)}
                    className={activeSort === key ? 'is-active' : ''}
                  >
                    {key === 'newest' ? 'Mới nhất' : 'Cũ nhất'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
