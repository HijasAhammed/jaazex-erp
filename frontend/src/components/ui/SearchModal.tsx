import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  X,
  FileText,
  Users,
  Package,
  Boxes,
  Receipt,
  FileBarChart2,
  Settings,
  Activity,
  ArrowRight,
} from 'lucide-react';

interface SearchItem {
  id: string;
  title: string;
  category: string;
  path: string;
  icon: React.ReactNode;
  keywords: string;
}

const SEARCHABLE_NAV_ITEMS: SearchItem[] = [
  {
    id: 'nav-dashboard',
    title: 'Workspace Dashboard',
    category: 'Workspace',
    path: '/dashboard',
    icon: <Activity className="w-4 h-4 text-blue-400" />,
    keywords: 'home dashboard kpi overview metrics',
  },
  {
    id: 'nav-customers',
    title: 'Customer Directory',
    category: 'Sales',
    path: '/customers',
    icon: <Users className="w-4 h-4 text-emerald-400" />,
    keywords: 'customers client accounts directory contacts',
  },
  {
    id: 'nav-products',
    title: 'Products & Price Catalog',
    category: 'Inventory',
    path: '/products',
    icon: <Package className="w-4 h-4 text-indigo-400" />,
    keywords: 'products sku items catalog pricing hardware',
  },
  {
    id: 'nav-inventory',
    title: 'Inventory & Stock Management',
    category: 'Inventory',
    path: '/inventory',
    icon: <Boxes className="w-4 h-4 text-amber-400" />,
    keywords: 'inventory warehouse stock movement balance',
  },
  {
    id: 'nav-invoices',
    title: 'Invoices & Billing',
    category: 'Sales',
    path: '/invoices',
    icon: <Receipt className="w-4 h-4 text-purple-400" />,
    keywords: 'invoices billing receipts outstanding overdue paid',
  },
  {
    id: 'nav-reports',
    title: 'Executive Financial & Sales Reports',
    category: 'Finance',
    path: '/reports',
    icon: <FileBarChart2 className="w-4 h-4 text-cyan-400" />,
    keywords: 'reports analytics profit loss revenue tax gst vat',
  },
  {
    id: 'nav-users',
    title: 'Team & User Permissions',
    category: 'Management',
    path: '/users',
    icon: <Users className="w-4 h-4 text-rose-400" />,
    keywords: 'users team members employees permissions roles',
  },
  {
    id: 'nav-security',
    title: 'Security & Permissions Matrix',
    category: 'Management',
    path: '/workspace/security',
    icon: <FileText className="w-4 h-4 text-blue-400" />,
    keywords: 'security roles permissions matrix rbac argon2id tokens',
  },
  {
    id: 'nav-settings',
    title: 'Organization Settings',
    category: 'Management',
    path: '/settings',
    icon: <Settings className="w-4 h-4 text-slate-400" />,
    keywords: 'settings organization preferences currency region tax',
  },
  {
    id: 'nav-health',
    title: 'System Health & Diagnostics',
    category: 'System',
    path: '/workspace/health',
    icon: <Activity className="w-4 h-4 text-emerald-400" />,
    keywords: 'health diagnostic database latency uptime status',
  },
];

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQuery('');
      setSelectedIndex(0);
    }
  }, [isOpen]);

  // Filter items based on query
  const filteredItems = query.trim()
    ? SEARCHABLE_NAV_ITEMS.filter((item) =>
        `${item.title} ${item.category} ${item.keywords}`
          .toLowerCase()
          .includes(query.toLowerCase())
      )
    : SEARCHABLE_NAV_ITEMS;

  const handleSelect = (path: string) => {
    navigate(path);
    onClose();
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(filteredItems.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % Math.max(filteredItems.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredItems[selectedIndex]) {
        handleSelect(filteredItems[selectedIndex].path);
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-slate-950/80 backdrop-blur-sm transition-opacity"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="relative flex items-center px-4 border-b border-slate-800">
          <Search className="w-5 h-5 text-slate-400 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search ERP modules, records, settings, reports... (Esc to close)"
            className="w-full px-3 py-4 bg-transparent text-white placeholder-slate-500 focus:outline-none text-sm"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="p-1 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Results List */}
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/60 p-2">
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No matching modules or records found for &quot;{query}&quot;
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isSelected = selectedIndex === idx;
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelect(item.path)}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition ${
                    isSelected ? 'bg-blue-600/20 text-blue-200' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    <div className="p-1.5 rounded-md bg-slate-800 border border-slate-700/60">
                      {item.icon}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-white">{item.title}</div>
                      <div className="text-[10px] text-slate-400">{item.category}</div>
                    </div>
                  </div>
                  <div className="flex items-center space-x-1 text-xs text-slate-500">
                    <span className="hidden sm:inline">Jump</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Search Footer Hints */}
        <div className="bg-slate-900/90 border-t border-slate-800 px-4 py-2.5 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center space-x-3">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-slate-300">
                ↑
              </kbd>{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-slate-300">
                ↓
              </kbd>{' '}
              Navigate
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-slate-300">
                ↵
              </kbd>{' '}
              Select
            </span>
          </div>
          <span>Jaazex Fast Navigator</span>
        </div>
      </div>
    </div>
  );
};

