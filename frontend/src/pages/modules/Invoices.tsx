import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency } from '../../data/demoData';
import { SalesService } from '../../services/sales.service';
import { MasterDataService } from '../../services/master-data.service';
import { InventoryService } from '../../services/inventory.service';
import { InvoiceDetails } from '../../components/InvoiceDetails';
import { INDIAN_STATES } from '../../utils/indian-states';
import type { Customer } from '../../types/master-data';
import {
  SalesInvoice,
  CreateSalesInvoicePayload,
  CreateCustomerPaymentPayload,
  CustomerTransactionHistory,
} from '../../types/sales';
import {
  Search,
  Filter,
  Plus,
  Download,
  Clock,
  Printer,
  CheckCircle,
  CreditCard,
  Trash2,
  FileText,
} from 'lucide-react';

export const Invoices: React.FC = () => {
  const { company, user, isAuthenticated, isLoading } = useAuth();
  const { showToast } = useToast();
  const currency = company?.currency || 'INR';
  const detailsScope = JSON.stringify([company?.id, user?.id, [...(user?.permissions || [])].sort()]);
  const canReadDetails = isAuthenticated && !isLoading && !!company?.id && !!user?.id
    && (user.companyId === undefined || user.companyId === company.id)
    && user.permissions.includes('invoices.read');
  const [selectedDetails, setSelectedDetails] = useState<{ id: string; scope: string } | null>(null);
  useEffect(() => { setSelectedDetails(null); }, [detailsScope, canReadDetails]);

  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Dropdowns data
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddSaving, setQuickAddSaving] = useState(false);
  const [quickAddError, setQuickAddError] = useState('');
  const [quickCustomer, setQuickCustomer] = useState({
    name: '', country: company?.country === 'UAE' ? 'UAE' : 'INDIA',
    state: company?.country === 'INDIA' ? company?.state || '' : '', phone: '', email: '', city: '', billingAddress: '', taxRegistrationNumber: '',
  });
  const canCreateCustomer = !!user?.permissions?.includes('customers.create');
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<SalesInvoice | null>(null);
  const [pdfModalInvoice, setPdfModalInvoice] = useState<any | null>(null);
  const [viewingCustomerHistory, setViewingCustomerHistory] = useState<CustomerTransactionHistory | null>(null);

  // New Invoice Form state
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [dueDateDays, setDueDateDays] = useState(30);
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [formLines, setFormLines] = useState<
    Array<{ productId: string; description: string; quantity: number; unitPrice: number; discountAmount: number }>
  >([{ productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 }]);

  // Record Payment Form state
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'CARD' | 'OTHER'>('BANK_TRANSFER');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      const res = await SalesService.listSalesInvoices({
        search: searchTerm || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        overdue: statusFilter === 'OVERDUE' ? true : undefined,
      });
      setInvoices(res.data || []);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to fetch invoices', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchMasterData = async () => {
    try {
      const [cusRes, prodRes, whList] = await Promise.all([
        MasterDataService.listCustomers({ limit: 100 }),
        MasterDataService.listProducts({ limit: 100 }),
        InventoryService.listWarehouses(),
      ]);
      setCustomers(cusRes.data || []);
      setProducts(prodRes.data || []);
      setWarehouses(whList || []);
    } catch (err) {
      console.error('Failed to fetch master data', err);
    }
  };

  useEffect(() => {
    fetchInvoices();
    fetchMasterData();
  }, [searchTerm, statusFilter]);

  const handleQuickCreateCustomer = async () => {
    const name = quickCustomer.name.trim();
    if (!name) { setQuickAddError('Customer name is required.'); return; }
    if (quickCustomer.country === 'INDIA' && !quickCustomer.state.trim()) {
      setQuickAddError('Select the Indian customer state for correct CGST/SGST or IGST treatment.');
      return;
    }
    setQuickAddSaving(true);
    setQuickAddError('');
    try {
      const created = await MasterDataService.createCustomer({
        name, customerType: 'BUSINESS', country: quickCustomer.country,
        currency, state: quickCustomer.country === 'INDIA' ? quickCustomer.state : undefined,
        phone: quickCustomer.phone.trim() || undefined,
        email: quickCustomer.email.trim() || undefined,
        city: quickCustomer.city.trim() || undefined,
        billingAddress: quickCustomer.billingAddress.trim() || undefined,
        taxRegistrationNumber: quickCustomer.taxRegistrationNumber.trim() || undefined,
      });
      setCustomers(prev => [...prev.filter(customer => customer.id !== created.id), created]);
      setSelectedCustomerId(created.id);
      setQuickAddOpen(false);
      setQuickCustomer({ name: '', country: company?.country === 'UAE' ? 'UAE' : 'INDIA', state: company?.country === 'INDIA' ? company?.state || '' : '',
        phone: '', email: '', city: '', billingAddress: '', taxRegistrationNumber: '' });
      showToast(`Customer "${created.name}" created and selected. Continue your invoice.`, 'success');
    } catch (err: any) {
      setQuickAddError(err?.response?.data?.error?.message || 'Could not save customer. Check the details and retry.');
    } finally {
      setQuickAddSaving(false);
    }
  };

  const handleAddLine = () => {
    setFormLines([
      ...formLines,
      { productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    if (formLines.length === 1) return;
    setFormLines(formLines.filter((_, i) => i !== index));
  };

  const handleProductChange = (index: number, productId: string) => {
    const p = products.find((prod) => prod.id === productId);
    const updated = [...formLines];
    updated[index].productId = productId;
    if (p) {
      updated[index].unitPrice = Number(p.sellingPrice || 0);
      updated[index].description = p.name;
    }
    setFormLines(updated);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      showToast('Please select a customer', 'error');
      return;
    }
    const validLines = formLines.filter((l) => l.productId && l.quantity > 0);
    if (validLines.length === 0) {
      showToast('Please add at least one line item with valid product and quantity > 0', 'error');
      return;
    }

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + (Number(dueDateDays) || 30));

    try {
      const payload: CreateSalesInvoicePayload = {
        customerId: selectedCustomerId,
        warehouseId: selectedWarehouseId || undefined,
        dueDate: dueDate.toISOString(),
        currency,
        notes: invoiceNotes || undefined,
        lines: validLines.map((l) => ({
          productId: l.productId,
          description: l.description,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          discountAmount: Number(l.discountAmount || 0),
        })),
      };

      const res = await SalesService.createSalesInvoice(payload);
      showToast(`Invoice ${res.data.invoiceNumber} created as DRAFT`, 'success');
      setIsCreateModalOpen(false);
      // Reset form
      setSelectedCustomerId('');
      setSelectedWarehouseId('');
      setInvoiceNotes('');
      setFormLines([{ productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 }]);
      fetchInvoices();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to create invoice', 'error');
    }
  };

  const handleFinalizeInvoice = async (id: string, invoiceNumber: string) => {
    if (!confirm(`Finalizing invoice ${invoiceNumber} will lock the invoice and deduct physical stock from inventory. Proceed?`)) return;
    try {
      await SalesService.finalizeSalesInvoice(id);
      showToast(`Invoice ${invoiceNumber} finalized & inventory stock updated!`, 'success');
      fetchInvoices();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to finalize invoice', 'error');
    }
  };

  const handleOpenPaymentModal = (invoice: SalesInvoice) => {
    setPaymentModalInvoice(invoice);
    setPaymentAmount(Number(invoice.balanceAmount));
    setPaymentRef('');
    setPaymentNotes('');
  };

  const handleRecordPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    if (paymentAmount <= 0) {
      showToast('Payment amount must be greater than zero', 'error');
      return;
    }
    if (paymentAmount > Number(paymentModalInvoice.balanceAmount)) {
      showToast('Payment amount cannot exceed outstanding balance', 'error');
      return;
    }

    try {
      const payload: CreateCustomerPaymentPayload = {
        customerId: paymentModalInvoice.customerId,
        salesInvoiceId: paymentModalInvoice.id,
        amount: Number(paymentAmount),
        paymentMethod,
        referenceNumber: paymentRef || undefined,
        notes: paymentNotes || undefined,
      };

      const res = await SalesService.recordPayment(payload);
      showToast(`Payment ${res.data.paymentNumber} recorded successfully!`, 'success');
      setPaymentModalInvoice(null);
      fetchInvoices();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to record payment', 'error');
    }
  };

  const handleViewPdf = async (id: string) => {
    try {
      const res = await SalesService.getInvoicePdf(id);
      setPdfModalInvoice(res.data);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to fetch invoice PDF preview', 'error');
    }
  };

  const handleViewCustomerHistory = async (customerId: string) => {
    try {
      const res = await SalesService.getCustomerTransactions(customerId);
      setViewingCustomerHistory(res.data);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to fetch customer balance history', 'error');
    }
  };

  const totalInvoiced = invoices.reduce((acc, inv) => acc + Number(inv.totalAmount || 0), 0);
  const totalPaid = invoices.reduce((acc, inv) => acc + Number(inv.paidAmount || 0), 0);
  const totalOutstanding = invoices.reduce((acc, inv) => acc + Number(inv.balanceAmount || 0), 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Invoices &amp; Accounts Receivable"
        description="Issue, track, and reconcile B2B invoices with transactional inventory deduction"
        actions={
          <div className="flex items-center space-x-2">
            <button
              onClick={() => showToast('Exporting invoices...', 'info')}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span>Create Invoice</span>
            </button>
          </div>
        }
      />

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Total Billed</p>
          <p className="text-2xl font-bold text-white mt-1">
            {formatCurrency(totalInvoiced, currency)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Reconciled Collections</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">
            {formatCurrency(totalPaid, currency)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Outstanding Balance</p>
          <p className="text-2xl font-bold text-amber-400 mt-1">
            {formatCurrency(totalOutstanding, currency)}
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search invoice number or customer..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Filter:</span>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="FINALIZED">Finalized (Unpaid)</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PAID">Paid</option>
            <option value="OVERDUE">Overdue Only</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Invoices Table */}
      {loading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center text-slate-400 text-xs">
          Loading sales invoices...
        </div>
      ) : invoices.length === 0 ? (
        <EmptyState
          title="No invoices found"
          description="Create your first B2B invoice to begin billing customers."
          actionText="Create Invoice"
          onAction={() => setIsCreateModalOpen(true)}
        />
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Customer Account</th>
                  <th className="py-3 px-4">Issue Date</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Total Amount</th>
                  <th className="py-3 px-4">Balance Due</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {invoices.map((inv) => {
                  const effectiveStatus = inv.computedStatus || inv.status;
                  return (
                    <tr key={inv.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3.5 px-4 font-mono font-bold text-white">
                        <button type="button" disabled={!canReadDetails || inv.companyId !== company?.id}
                          onClick={() => setSelectedDetails({ id: inv.id, scope: detailsScope })}
                          className="text-blue-400 hover:text-blue-300 underline disabled:text-slate-400 disabled:no-underline"
                          aria-label={`View invoice ${inv.invoiceNumber}`}>
                          {inv.invoiceNumber}
                        </button>
                      </td>

                      <td className="py-3.5 px-4 font-medium text-slate-200">
                        <button
                          onClick={() => handleViewCustomerHistory(inv.customerId)}
                          className="hover:text-blue-400 underline text-left"
                          title="Click to view full customer ledger"
                        >
                          {inv.customer?.name || 'N/A'}
                        </button>
                      </td>

                      <td className="py-3.5 px-4 text-slate-400">
                        {new Date(inv.invoiceDate).toLocaleDateString()}
                      </td>

                      <td className="py-3.5 px-4 text-slate-400">
                        <div className="flex items-center space-x-1">
                          <Clock className="w-3 h-3 text-slate-500" />
                          <span>{new Date(inv.dueDate).toLocaleDateString()}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-white">
                        {formatCurrency(Number(inv.totalAmount), inv.currency || currency)}
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-amber-400">
                        {formatCurrency(Number(inv.balanceAmount), inv.currency || currency)}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            effectiveStatus === 'PAID'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : effectiveStatus === 'PARTIALLY_PAID'
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                              : effectiveStatus === 'OVERDUE'
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                              : effectiveStatus === 'FINALIZED'
                              ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                              : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                          }`}
                        >
                          {effectiveStatus}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right space-x-1.5">
                        <button type="button" disabled={!canReadDetails || inv.companyId !== company?.id}
                          onClick={() => setSelectedDetails({ id: inv.id, scope: detailsScope })}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-50"
                          aria-label={`View details for ${inv.invoiceNumber}`}>View</button>
                        <button
                          onClick={() => handleViewPdf(inv.id)}
                          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                          title="View / Print PDF"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {inv.status === 'DRAFT' && (
                          <button
                            onClick={() => handleFinalizeInvoice(inv.id, inv.invoiceNumber)}
                            className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white transition text-xs font-medium inline-flex items-center space-x-1"
                            title="Finalize invoice & deduct physical stock"
                          >
                            <CheckCircle className="w-3 h-3" />
                            <span>Finalize</span>
                          </button>
                        )}

                        {['FINALIZED', 'PARTIALLY_PAID', 'OVERDUE'].includes(effectiveStatus) && Number(inv.balanceAmount) > 0 && (
                          <button
                            onClick={() => handleOpenPaymentModal(inv)}
                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white transition text-xs font-medium inline-flex items-center space-x-1"
                          >
                            <CreditCard className="w-3 h-3" />
                            <span>Pay</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE INVOICE MODAL */}
      {canReadDetails && company && selectedDetails?.scope === detailsScope && (
        <InvoiceDetails key={`${detailsScope}:${selectedDetails.id}`} invoiceId={selectedDetails.id}
          companyId={company.id} country={company.country}
          canUpdateWarehouse={user?.permissions.includes('invoices.update') === true}
          onClose={() => setSelectedDetails(null)} />
      )}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
              <h3 className="text-sm font-semibold text-white">Create B2B Invoice</h3>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateInvoice} className="p-6 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-medium text-slate-300">Customer Account *</label>
                    {canCreateCustomer && <button type="button" onClick={() => { setQuickAddOpen(open => !open); setQuickAddError(''); }} className="text-xs text-blue-400 hover:text-blue-300 font-semibold">{quickAddOpen ? 'Close' : '+ Add Customer'}</button>}
                  </div>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select Customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.customerCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Dispatch Warehouse</label>
                  <select
                    value={selectedWarehouseId}
                    onChange={(e) => setSelectedWarehouseId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select Warehouse...</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.warehouseCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Payment Terms (Days)</label>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={dueDateDays}
                    onChange={(e) => setDueDateDays(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {quickAddOpen && canCreateCustomer && (
                <section aria-label="Add customer without leaving invoice" className="border border-blue-500/30 bg-slate-950 rounded-lg p-4 space-y-3">
                  <h4 className="text-sm font-semibold text-white">New customer</h4>
                  {company?.country === 'INDIA' && company?.state && <p className="text-xs text-blue-300">Local shop default: {company.state}. Change the state if the actual place of supply is elsewhere.</p>}
                  <p className="text-xs text-slate-400">Save this customer here; your invoice items and notes will stay unchanged.</p>
                  {quickAddError && <p role="alert" className="text-xs text-rose-300">{quickAddError}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs text-slate-300">Customer name *
                      <input type="text" value={quickCustomer.name} onChange={e => setQuickCustomer({...quickCustomer,name:e.target.value})}
                        className="mt-1 w-full p-2 bg-slate-900 border border-slate-700 rounded text-white" placeholder="Customer or business name" />
                    </label>
                    <label className="text-xs text-slate-300">Customer country *
                      <select value={quickCustomer.country} onChange={e => setQuickCustomer({...quickCustomer,country:e.target.value,state:e.target.value === 'INDIA' ? company?.state || '' : ''})}
                        className="mt-1 w-full p-2 bg-slate-900 border border-slate-700 rounded text-white">
                        <option value="INDIA">India</option><option value="UAE">UAE</option>
                      </select>
                    </label>
                    {quickCustomer.country === 'INDIA' && (
                      <label className="text-xs text-slate-300">State / Place of supply *
                        <select required value={quickCustomer.state} onChange={e => setQuickCustomer({...quickCustomer,state:e.target.value})}
                          className="mt-1 w-full p-2 bg-slate-900 border border-slate-700 rounded text-white">
                          <option value="">Select state</option>
                          {INDIAN_STATES.map(state => <option value={state} key={state}>{state}</option>)}
                        </select>
                      </label>
                    )}
                    <label className="text-xs text-slate-300">Phone
                      <input type="tel" value={quickCustomer.phone} onChange={e => setQuickCustomer({...quickCustomer,phone:e.target.value})}
                        className="mt-1 w-full p-2 bg-slate-900 border border-slate-700 rounded text-white" />
                    </label>
                    <label className="text-xs text-slate-300">Email
                      <input type="email" value={quickCustomer.email} onChange={e => setQuickCustomer({...quickCustomer,email:e.target.value})}
                        className="mt-1 w-full p-2 bg-slate-900 border border-slate-700 rounded text-white" />
                    </label>
                    <label className="text-xs text-slate-300">City
                      <input value={quickCustomer.city} onChange={e => setQuickCustomer({...quickCustomer,city:e.target.value})}
                        className="mt-1 w-full p-2 bg-slate-900 border border-slate-700 rounded text-white" />
                    </label>
                    <label className="text-xs text-slate-300">GSTIN / TRN (optional)
                      <input value={quickCustomer.taxRegistrationNumber} onChange={e => setQuickCustomer({...quickCustomer,taxRegistrationNumber:e.target.value})}
                        className="mt-1 w-full p-2 bg-slate-900 border border-slate-700 rounded text-white" />
                    </label>
                  </div>
                  <label className="block text-xs text-slate-300">Billing address
                    <textarea rows={2} value={quickCustomer.billingAddress} onChange={e => setQuickCustomer({...quickCustomer,billingAddress:e.target.value})}
                      className="mt-1 w-full p-2 bg-slate-900 border border-slate-700 rounded text-white" />
                  </label>
                  <div className="flex items-center justify-end gap-3">
                    <button type="button" disabled={quickAddSaving} onClick={() => { setQuickAddOpen(false); setQuickAddError(''); }}
                      className="text-xs text-slate-300">Cancel</button>
                    <button type="button" disabled={quickAddSaving} onClick={handleQuickCreateCustomer}
                      className="rounded bg-blue-600 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50">
                      {quickAddSaving ? 'Saving customer...' : 'Save & Select Customer'}
                    </button>
                  </div>
                </section>
              )}

              {/* Line Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-slate-300">Invoice Items *</label>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="text-xs text-blue-400 hover:text-blue-300 flex items-center space-x-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Item</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {formLines.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-950/60 p-2 rounded-lg border border-slate-800/80">
                      <div className="col-span-5">
                        <select
                          value={line.productId}
                          onChange={(e) => handleProductChange(idx, e.target.value)}
                          required
                          className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                        >
                          <option value="">Select Product...</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.sku})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-2">
                        <input
                          type="number"
                          min="1"
                          placeholder="Qty"
                          aria-label={`Quantity for invoice item ${idx + 1}`}
                          onFocus={event => event.currentTarget.select()}
                          value={line.quantity}
                          onChange={(e) => {
                            const updated = [...formLines];
                            updated[idx].quantity = Number(e.target.value);
                            setFormLines(updated);
                          }}
                          className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Unit Price"
                          aria-label={`Unit price for invoice item ${idx + 1}`}
                          onFocus={event => event.currentTarget.select()}
                          value={line.unitPrice}
                          onChange={(e) => {
                            const updated = [...formLines];
                            updated[idx].unitPrice = Number(e.target.value);
                            setFormLines(updated);
                          }}
                          className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="col-span-2 font-mono text-xs text-right text-emerald-400 font-semibold">
                        {formatCurrency((line.quantity || 0) * (line.unitPrice || 0), currency)}
                      </div>

                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          className="text-rose-400 hover:text-rose-300 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Invoice Notes</label>
                <textarea
                  rows={2}
                  value={invoiceNotes}
                  onChange={(e) => setInvoiceNotes(e.target.value)}
                  placeholder="Bank account details, PO reference, or statutory notes..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="pt-4 border-t border-slate-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                >
                  Save Draft Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECORD PAYMENT MODAL */}
      {paymentModalInvoice && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-md overflow-hidden shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-white">Record Customer Payment</h3>
              <button
                onClick={() => setPaymentModalInvoice(null)}
                className="text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 text-xs space-y-1">
              <p className="text-slate-400">Invoice: <span className="text-white font-mono font-bold">{paymentModalInvoice.invoiceNumber}</span></p>
              <p className="text-slate-400">Customer: <span className="text-white font-medium">{paymentModalInvoice.customer?.name}</span></p>
              <p className="text-slate-400">Outstanding Balance: <span className="text-amber-400 font-bold font-mono">{formatCurrency(Number(paymentModalInvoice.balanceAmount), paymentModalInvoice.currency)}</span></p>
            </div>

            <form onSubmit={handleRecordPaymentSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Payment Amount *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={Number(paymentModalInvoice.balanceAmount)}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500 font-mono font-bold text-emerald-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e: any) => setPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS/IMPS)</option>
                  <option value="CASH">Cash</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="UPI">UPI / Instant Transfer</option>
                  <option value="CARD">Credit / Debit Card</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Reference / UTR #</label>
                <input
                  type="text"
                  placeholder="e.g. UTR12345678"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setPaymentModalInvoice(null)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                >
                  Post Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PDF PREVIEW MODAL */}
      {pdfModalInvoice && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                <FileText className="w-4 h-4 text-blue-400" />
                <span>Invoice PDF Preview: {pdfModalInvoice.invoice?.invoiceNumber}</span>
              </h3>
              <button
                onClick={() => setPdfModalInvoice(null)}
                className="text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 text-xs space-y-3 font-sans">
              <div className="flex justify-between border-b border-slate-800 pb-2">
                <div>
                  <h4 className="font-bold text-white text-sm">{pdfModalInvoice.company?.name}</h4>
                  <p className="text-slate-400 text-[11px]">{pdfModalInvoice.company?.country} ({pdfModalInvoice.company?.currency})</p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold text-blue-400">{pdfModalInvoice.invoice?.invoiceNumber}</p>
                  <p className="text-slate-400 text-[11px]">Date: {new Date(pdfModalInvoice.invoice?.invoiceDate).toLocaleDateString()}</p>
                </div>
              </div>

              <div>
                <p className="text-slate-400 font-medium">Billed To:</p>
                <p className="text-white font-bold">{pdfModalInvoice.invoice?.customer?.name}</p>
              </div>

              <table className="w-full text-left text-xs border-t border-slate-800 pt-2">
                <thead>
                  <tr className="text-slate-500 uppercase text-[10px]">
                    <th className="py-1">Description</th>
                    <th className="py-1">Qty</th>
                    <th className="py-1 text-right">Price</th>
                    <th className="py-1 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40">
                  {pdfModalInvoice.invoice?.lines?.map((l: any, i: number) => (
                    <tr key={i}>
                      <td className="py-1.5 text-slate-200">{l.product?.name || l.description}</td>
                      <td className="py-1.5 text-slate-400">{l.quantity}</td>
                      <td className="py-1.5 text-right font-mono text-slate-300">{formatCurrency(Number(l.unitPrice), pdfModalInvoice.company?.currency)}</td>
                      <td className="py-1.5 text-right font-mono text-white">{formatCurrency(Number(l.lineTotal), pdfModalInvoice.company?.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="pt-2 border-t border-slate-800 flex justify-between font-semibold text-white">
                <span>Total Amount:</span>
                <span className="font-mono font-bold text-emerald-400">
                  {formatCurrency(Number(pdfModalInvoice.invoice?.totalAmount), pdfModalInvoice.company?.currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                onClick={() => setPdfModalInvoice(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
              >
                Close
              </button>
              <button
                onClick={async () => {
                  try {
                    await SalesService.downloadInvoicePdf(
                      pdfModalInvoice.invoice.id,
                      pdfModalInvoice.invoice.invoiceNumber
                    );
                    showToast('PDF downloaded successfully', 'success');
                  } catch (err: any) {
                    showToast('Failed to download invoice PDF', 'error');
                  }
                }}
                className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-sm transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMER LEDGER / HISTORY MODAL */}
      {viewingCustomerHistory && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-xl p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Customer Ledger: {viewingCustomerHistory.customer.name}
                </h3>
                <p className="text-xs text-slate-400">Code: {viewingCustomerHistory.customer.customerCode}</p>
              </div>
              <button
                onClick={() => setViewingCustomerHistory(null)}
                className="text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950 p-3 rounded-lg border border-slate-800">
              <div>
                <p className="text-[10px] text-slate-400 uppercase font-semibold">Total Invoiced</p>
                <p className="text-sm font-bold text-white font-mono mt-0.5">{formatCurrency(Number(viewingCustomerHistory.summary.totalInvoiced), currency)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase font-semibold">Total Paid</p>
                <p className="text-sm font-bold text-emerald-400 font-mono mt-0.5">{formatCurrency(Number(viewingCustomerHistory.summary.totalPaid), currency)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase font-semibold">Outstanding</p>
                <p className="text-sm font-bold text-amber-400 font-mono mt-0.5">{formatCurrency(Number(viewingCustomerHistory.summary.outstandingBalance), currency)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase font-semibold">Overdue</p>
                <p className="text-sm font-bold text-rose-400 font-mono mt-0.5">{formatCurrency(Number(viewingCustomerHistory.summary.overdueBalance), currency)}</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3">
              <h4 className="text-xs font-semibold text-slate-300">Payment History Records</h4>
              {viewingCustomerHistory.payments.length === 0 ? (
                <p className="text-xs text-slate-500">No payment records logged for this customer.</p>
              ) : (
                <div className="bg-slate-950 rounded-lg p-3 border border-slate-800 space-y-2">
                  {viewingCustomerHistory.payments.map((p) => (
                    <div key={p.id} className="flex justify-between items-center text-xs border-b border-slate-800/60 pb-2 last:border-b-0 last:pb-0">
                      <div>
                        <p className="text-white font-bold font-mono">{p.paymentNumber}</p>
                        <p className="text-slate-500 text-[10px]">{new Date(p.paymentDate).toLocaleDateString()} • {p.paymentMethod}</p>
                      </div>
                      <p className="text-emerald-400 font-bold font-mono">{formatCurrency(Number(p.amount), p.currency)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setViewingCustomerHistory(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
