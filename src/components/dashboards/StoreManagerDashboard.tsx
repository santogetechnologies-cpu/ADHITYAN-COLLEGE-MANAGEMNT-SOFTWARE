import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Package, AlertTriangle, ShoppingCart, Users, BarChart3, FileText,
  QrCode, Building, BookOpen, Shirt, FlaskConical, Loader2, Plus,
  Download, CheckCircle, Scan, ShoppingBag, Pencil, Trash2, Search
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { InventoryItem, InventoryTransaction, StoreProduct, StoreOrder } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { StudentSearchSelect } from '@/components/shared/StudentSearchSelect';
import { askConfirm, askText } from '@/lib/dialogs';
import { StoreFinanceSection } from '@/components/store/StoreFinanceSection';
import { storeFinanceService, type StoreFinanceLedger } from '@/services/storeFinanceService';
import { StoreProductImageUpload, uploadStoreProductImage } from '@/components/store/StoreProductImageUpload';
import { useAuth } from '@/context/AuthContext';

interface StoreVendor {
  id: string;
  name: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  category?: string;
  notes?: string;
}

export default function StoreManagerDashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const validTabs = ['overview', 'store_finance', 'orders', 'products', 'inventory', 'vendors'];
  const urlTab = searchParams.get('tab');
  const activeTab = urlTab && validTabs.includes(urlTab) ? urlTab : 'overview';
  const handleTabChange = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'overview') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [storeProducts, setStoreProducts] = useState<StoreProduct[]>([]);
  const [storeOrders, setStoreOrders] = useState<StoreOrder[]>([]);
  const [vendors, setVendors] = useState<StoreVendor[]>([]);
  const [storeFinanceLedger, setStoreFinanceLedger] = useState<StoreFinanceLedger>({ bills: [], transactions: [] });

  // Filters
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState('all');
  const [auditLowStockOnly, setAuditLowStockOnly] = useState(false);

  // Dialog States
  const [purchaseOrderDialogOpen, setPurchaseOrderDialogOpen] = useState(false);
  const [addItemDialogOpen, setAddItemDialogOpen] = useState(false);
  const [distributionDialogOpen, setDistributionDialogOpen] = useState(false);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [scannerDialogOpen, setScannerDialogOpen] = useState(false);
  const [scannerAction, setScannerAction] = useState<'issue' | 'return'>('issue');
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportTitle, setReportTitle] = useState('');
  const [reportData, setReportData] = useState<any[]>([]);

  // Wastage Dialog
  const [wastageDialogOpen, setWastageDialogOpen] = useState(false);
  const [wastageForm, setWastageForm] = useState({ item_name: '', quantity: '' as string | number, reason: '' });

  // Vendor Dialog
  const [vendorDialogOpen, setVendorDialogOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<StoreVendor | null>(null);
  const [vendorForm, setVendorForm] = useState({ name: '', contact_person: '', phone: '', email: '', category: 'General', notes: '' });

  // Edit Store Product
  const [addStoreProductDialogOpen, setAddStoreProductDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StoreProduct | null>(null);
  const [newStoreProduct, setNewStoreProduct] = useState({
    name: '', category: 'Clinical Equipment', price: '' as string | number, stock: '' as string | number, description: '', image_url: ''
  });
  const [productImageFile, setProductImageFile] = useState<File | null>(null);

  // Forms
  const [newPO, setNewPO] = useState({ item_name: '', quantity: '' as string | number, supplier: '', category: 'General' });
  const [newItem, setNewItem] = useState({ name: '', category: 'Stationery', current_stock: '' as string | number, minimum_stock: '' as string | number, unit: '' });
  const [distributionForm, setDistributionForm] = useState({ category: 'Books', item_name: '', student_name: '', quantity: '' as string | number, barcode: '' });
  const [returnForm, setReturnForm] = useState({ item_name: '', student_name: '', quantity: '' as string | number, reason: 'End of Term' });
  const [scannedBarcode, setScannedBarcode] = useState('');

  const loadStoreData = useCallback(async () => {
    try {
      const [items, txs, prods, orders, vends, finLedger] = await Promise.all([
        db.getInventoryItems(),
        db.getInventoryTransactions(),
        db.getStoreProducts(),
        db.getStoreOrders(),
        db.getStoreVendors(),
        storeFinanceService.getLedger(),
      ]);
      setInventoryItems(items || []);
      setTransactions(txs || []);
      setStoreProducts(prods || []);
      setStoreOrders(orders || []);
      setVendors(vends || []);
      setStoreFinanceLedger(finLedger || { bills: [], transactions: [] });
    } catch (err) {
      console.error('Failed to load store data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadStoreData(); }, [loadStoreData]);

  useRealtimeSubscription({ table: 'inventory_items', onChange: loadStoreData, onReconnect: loadStoreData });
  useRealtimeSubscription({ table: 'inventory_transactions', onChange: loadStoreData, onReconnect: loadStoreData });
  useRealtimeSubscription({ table: 'store_products', onChange: loadStoreData, onReconnect: loadStoreData });
  useRealtimeSubscription({ table: 'store_orders', onChange: loadStoreData, onReconnect: loadStoreData });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadStoreData, onReconnect: loadStoreData });

  const lowStockItems = useMemo(() => inventoryItems.filter(i => i.current_stock <= i.minimum_stock), [inventoryItems]);
  const recentDistributions = useMemo(() => transactions.filter(t => t.type === 'Issue'), [transactions]);
  const purchaseOrders = useMemo(() => transactions.filter(t => t.type === 'Order'), [transactions]);
  const totalStockUnits = useMemo(() => inventoryItems.reduce((acc, curr) => acc + (curr.current_stock || 0), 0), [inventoryItems]);
  const pendingOrdersCount = useMemo(() => purchaseOrders.filter(p => p.status === 'pending' || p.status === 'processing').length, [purchaseOrders]);

  // Active held balances per (item_name, recipient) for easy returns
  const activeHoldings = useMemo(() => {
    const map = new Map<string, { item_name: string; recipient: string; held: number }>();
    transactions.forEach(t => {
      if (t.status !== 'completed' || !t.recipient) return;
      if (t.type !== 'Issue' && t.type !== 'Adjustment') return;
      if (t.type === 'Adjustment' && String(t.note || '').startsWith('Wastage:')) return;
      const key = `${t.item_name.toLowerCase()}__${t.recipient.toLowerCase()}`;
      const cur = map.get(key) || { item_name: t.item_name, recipient: t.recipient, held: 0 };
      cur.held += t.type === 'Issue' ? t.quantity : -t.quantity;
      map.set(key, cur);
    });
    return Array.from(map.values()).filter(x => x.held > 0);
  }, [transactions]);

  const inventoryStats = [
    { title: 'Total Stock Units', value: totalStockUnits.toLocaleString(), icon: Package, trend: `${inventoryItems.length} catalog items` },
    { title: 'Low Stock Alerts', value: lowStockItems.length.toString(), icon: AlertTriangle, trend: `${lowStockItems.filter(i => i.urgency === 'critical' || i.urgency === 'high').length} critical/high` },
    { title: 'Open Purchase Orders', value: pendingOrdersCount.toString(), icon: ShoppingCart, trend: `${purchaseOrders.length} total POs` },
    { title: 'Active Store Items', value: storeProducts.length.toString(), icon: BarChart3, trend: `${storeOrders.length} campus orders` },
  ];

  // Add Inventory Item
  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.name.trim()) {
      toast({ title: 'Validation Error', description: 'Item name is required.', variant: 'destructive' });
      return;
    }
    if (!newItem.unit.trim()) {
      toast({ title: 'Validation Error', description: 'Unit is required.', variant: 'destructive' });
      return;
    }
    const cur = Number(newItem.current_stock);
    const min = Number(newItem.minimum_stock);
    if (newItem.current_stock === '' || newItem.minimum_stock === '' || !Number.isFinite(cur) || !Number.isFinite(min) || cur < 0 || min < 1) {
      toast({ title: 'Validation Error', description: 'Stock cannot be negative and minimum stock must be at least 1.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const urgency = cur === 0 ? 'critical' : cur <= min ? 'high' : 'medium';
      const created = await db.createInventoryItem({ ...newItem, current_stock: cur, minimum_stock: min, urgency } as any);
      if (created) {
        toast({ title: 'Item Added', description: `${created.name} added to inventory.` });
        setAddItemDialogOpen(false);
        setNewItem({ name: '', category: 'Stationery', current_stock: '' as string | number, minimum_stock: '' as string | number, unit: '' });
        await loadStoreData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Edit Min Stock Level
  const handleEditMinStock = async (item: InventoryItem) => {
    const v = await askText(`Set minimum stock alert level for "${item.name}"`, {
      title: 'Configure Minimum Stock',
      inputType: 'number',
      defaultValue: String(item.minimum_stock),
      required: true,
      confirmLabel: 'Update Threshold',
    });
    if (!v) return;
    const minVal = Math.max(1, Math.round(Number(v)));
    if (!Number.isFinite(minVal) || minVal < 1) {
      toast({ title: 'Invalid threshold', description: 'Minimum stock must be at least 1.', variant: 'destructive' });
      return;
    }
    const ok = await db.updateInventoryItem(item.id, { minimum_stock: minVal });
    if (ok) {
      toast({ title: 'Threshold Updated', description: `${item.name} minimum stock set to ${minVal} ${item.unit}.` });
      await loadStoreData();
    }
  };

  // Log Wastage / Damage
  const handleLogWastage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wastageForm.item_name || wastageForm.quantity <= 0) return;
    setSubmitting(true);
    const res = await db.logInventoryWastage({
      itemName: wastageForm.item_name,
      quantity: Number(wastageForm.quantity),
      reason: wastageForm.reason,
    });
    setSubmitting(false);
    if (res.success) {
      toast({ title: 'Wastage Logged', description: `Deducted ${wastageForm.quantity}x ${wastageForm.item_name}.` });
      setWastageDialogOpen(false);
      setWastageForm({ item_name: '', quantity: 1, reason: '' });
      await loadStoreData();
    } else {
      toast({ title: 'Wastage Failed', description: res.error, variant: 'destructive' });
    }
  };

  // Create Purchase Order
  const handleCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPO.item_name.trim() || !newPO.supplier.trim() || newPO.quantity <= 0) {
      toast({ title: 'Validation Error', description: 'Please select an item, vendor, and valid quantity.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await db.createPurchaseOrder({
        itemName: newPO.item_name,
        quantity: Number(newPO.quantity),
        supplier: newPO.supplier,
        department: newPO.category,
      });
      if (res.success) {
        toast({ title: 'Purchase Order Placed', description: `Ordered ${newPO.quantity}x ${newPO.item_name} from ${newPO.supplier}.` });
        setPurchaseOrderDialogOpen(false);
        setNewPO({ item_name: '', quantity: 10, supplier: '', category: 'General' });
        await loadStoreData();
      } else {
        toast({ title: 'Order Failed', description: res.error, variant: 'destructive' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Issue Item Distribution
  const handleDistributeItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!distributionForm.item_name.trim() || !distributionForm.student_name.trim() || distributionForm.quantity <= 0) {
      toast({ title: 'Validation Error', description: 'Select an item, recipient student, and quantity.', variant: 'destructive' });
      return;
    }
    const matchedItem = inventoryItems.find(i => i.name.toLowerCase() === distributionForm.item_name.trim().toLowerCase());
    if (matchedItem && distributionForm.quantity > matchedItem.current_stock) {
      toast({ title: 'Insufficient Stock', description: `Only ${matchedItem.current_stock} ${matchedItem.unit} available.`, variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await db.issueItemDistribution({
        itemName: distributionForm.item_name,
        quantity: Number(distributionForm.quantity),
        studentName: distributionForm.student_name,
        department: distributionForm.category,
      });
      if (res.success) {
        toast({ title: 'Distribution Recorded', description: `Issued ${distributionForm.quantity}x ${distributionForm.item_name} to ${distributionForm.student_name}.` });
        setDistributionDialogOpen(false);
        setDistributionForm({ category: 'Books', item_name: '', student_name: '', quantity: 1, barcode: '' });
        await loadStoreData();
      } else {
        toast({ title: 'Distribution Failed', description: res.error, variant: 'destructive' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Return Item
  const handleReturnItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnForm.item_name.trim() || !returnForm.student_name.trim() || returnForm.quantity <= 0) {
      toast({ title: 'Validation Error', description: 'Please select item, recipient, and quantity.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await db.returnItemDistribution({
        itemName: returnForm.item_name,
        quantity: Number(returnForm.quantity),
        studentName: returnForm.student_name,
        reason: returnForm.reason,
      });
      if (res.success) {
        toast({ title: 'Return Processed', description: `Restocked ${returnForm.quantity}x ${returnForm.item_name} from ${returnForm.student_name}.` });
        setReturnDialogOpen(false);
        setReturnForm({ item_name: '', student_name: '', quantity: 1, reason: 'End of Term' });
        await loadStoreData();
      } else {
        toast({ title: 'Return Failed', description: res.error, variant: 'destructive' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Store Orders & Products
  const handleUpdateOrderStatus = async (orderId: string, status: string) => {
    try {
      const ok = await db.updateStoreOrderStatus(orderId, status);
      if (ok) {
        toast({ title: 'Order Status Updated', description: `Order status changed to ${status}.` });
        await loadStoreData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    }
  };

  const handleAdjustProductStock = async (productId: string, currentStock: number, delta: number) => {
    const newStock = Math.max(0, currentStock + delta);
    const ok = await db.updateStoreProduct(productId, { stock: newStock });
    if (ok) {
      toast({ title: 'Stock Updated', description: `Stock adjusted to ${newStock} units.` });
      await loadStoreData();
    }
  };

  const openAddProductModal = () => {
    setEditingProduct(null);
    setProductImageFile(null);
    setNewStoreProduct({ name: '', category: 'Clinical Equipment', price: '', stock: '', description: '', image_url: '' });
    setAddStoreProductDialogOpen(true);
  };

  const openEditProductModal = (prod: StoreProduct) => {
    setEditingProduct(prod);
    setProductImageFile(null);
    setNewStoreProduct({
      name: prod.name,
      category: prod.category || 'Clinical Equipment',
      price: Number(prod.price),
      stock: Number(prod.stock),
      description: prod.description || '',
      image_url: prod.image_url || '',
    });
    setAddStoreProductDialogOpen(true);
  };

  const handleSaveStoreProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(newStoreProduct.price);
    const parsedStock = Number(newStoreProduct.stock);
    if (!newStoreProduct.name.trim() || newStoreProduct.price === '' || newStoreProduct.stock === '' || !Number.isFinite(parsedPrice) || !Number.isFinite(parsedStock) || parsedPrice <= 0 || parsedStock < 0) {
      toast({ title: 'Validation Error', description: 'Valid product name, price (> 0), and stock (>= 0) are required.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      let resolvedImageUrl = newStoreProduct.image_url?.trim() || '';
      if (productImageFile) {
        resolvedImageUrl = await uploadStoreProductImage(productImageFile, user?.id);
      }

      if (editingProduct) {
        const ok = await db.updateStoreProduct(editingProduct.id, {
          name: newStoreProduct.name.trim(),
          category: newStoreProduct.category,
          price: Number(newStoreProduct.price),
          stock: Number(newStoreProduct.stock),
          description: newStoreProduct.description.trim(),
          image_url: resolvedImageUrl || '/placeholder.svg',
        });
        if (ok) toast({ title: 'Product Updated', description: `${newStoreProduct.name.trim()} updated.` });
      } else {
        const res = await db.createStoreProduct({
          name: newStoreProduct.name.trim(),
          category: newStoreProduct.category,
          price: Number(newStoreProduct.price),
          stock: Number(newStoreProduct.stock),
          description: newStoreProduct.description.trim(),
          ...(resolvedImageUrl ? { image_url: resolvedImageUrl } : {}),
        } as any);
        if (res) toast({ title: 'Store Product Created', description: `${res.name} added to catalog.` });
      }
      setProductImageFile(null);
      setAddStoreProductDialogOpen(false);
      await loadStoreData();
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProduct = async (prod: StoreProduct) => {
    const yes = await askConfirm(`Remove "${prod.name}" from Store Catalog?`, { title: 'Delete Product', destructive: true });
    if (!yes) return;
    const ok = await db.deleteStoreProduct(prod.id);
    if (ok) {
      toast({ title: 'Product Removed' });
      await loadStoreData();
    }
  };

  // Vendor CRUD
  const openVendorModal = (v?: StoreVendor) => {
    setEditingVendor(v || null);
    setVendorForm(v ? {
      name: v.name, contact_person: v.contact_person || '', phone: v.phone || '',
      email: v.email || '', category: v.category || 'General', notes: v.notes || ''
    } : { name: '', contact_person: '', phone: '', email: '', category: 'General', notes: '' });
    setVendorDialogOpen(true);
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorForm.name.trim()) return;
    const next = editingVendor
      ? vendors.map(v => v.id === editingVendor.id ? { ...v, ...vendorForm, name: vendorForm.name.trim() } : v)
      : [{ id: crypto.randomUUID(), ...vendorForm, name: vendorForm.name.trim() }, ...vendors];
    const ok = await db.saveStoreVendors(next);
    if (ok) {
      setVendors(next);
      setVendorDialogOpen(false);
      toast({ title: editingVendor ? 'Vendor Updated' : 'Vendor Added' });
    } else {
      toast({ title: 'Failed to save vendor', variant: 'destructive' });
    }
  };

  const handleDeleteVendor = async (vendorId: string) => {
    const next = vendors.filter(v => v.id !== vendorId);
    const ok = await db.saveStoreVendors(next);
    if (ok) {
      setVendors(next);
      toast({ title: 'Vendor Removed' });
    }
  };

  // Barcode / QR Lookup for Issue or Return
  const handleBarcodeLookup = () => {
    const q = scannedBarcode.trim().toLowerCase();
    if (!q) return;
    const match = inventoryItems.find(i =>
      i.id.toLowerCase() === q ||
      i.name.toLowerCase().includes(q) ||
      i.category.toLowerCase().includes(q)
    );
    if (match) {
      toast({ title: 'Barcode Matched', description: `${match.name} (Stock: ${match.current_stock} ${match.unit})` });
      setScannerDialogOpen(false);
      setScannedBarcode('');
      if (scannerAction === 'issue') {
        setDistributionForm(prev => ({ ...prev, item_name: match.name, category: match.category, barcode: scannedBarcode }));
        setDistributionDialogOpen(true);
      } else {
        setReturnForm(prev => ({ ...prev, item_name: match.name }));
        setReturnDialogOpen(true);
      }
    } else {
      toast({ title: 'Not Found', description: `No inventory item matching "${scannedBarcode}".`, variant: 'destructive' });
    }
  };

  // CSV Export Helpers
  const downloadCsv = (filename: string, headers: string[], rows: any[][]) => {
    const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportAuditCSV = () => {
    if (inventoryItems.length === 0) {
      toast({ title: 'No Data', description: 'No inventory items available to export.' });
      return;
    }
    downloadCsv(
      `Inventory_Audit_${new Date().toISOString().split('T')[0]}.csv`,
      ['Item Name', 'Category', 'Current Stock', 'Minimum Stock', 'Unit', 'Urgency', 'Status'],
      inventoryItems.map(i => [i.name, i.category, i.current_stock, i.minimum_stock, i.unit, i.urgency, i.current_stock <= i.minimum_stock ? 'Low Stock' : 'Adequate'])
    );
    toast({ title: 'Audit Exported' });
  };

  // All 6 Real Reports
  const openReport = (type: string) => {
    setReportTitle(type);
    if (type === 'Usage Report') {
      setReportData(transactions.filter(t => t.type === 'Issue').map(t => ({
        title: t.item_name,
        subtitle: `Issued to ${t.recipient || 'Recipient'} (${t.department || 'Store'}) • ${t.created_at ? new Date(t.created_at).toLocaleDateString() : ''}`,
        badge: `Qty: ${t.quantity}`,
      })));
    } else if (type === 'Wastage Report') {
      setReportData(transactions.filter(t => t.type === 'Adjustment' && String(t.note || '').startsWith('Wastage:')).map(t => ({
        title: t.item_name,
        subtitle: `${t.note} • ${t.created_at ? new Date(t.created_at).toLocaleDateString() : ''}`,
        badge: `Lost: ${t.quantity}`,
      })));
    } else if (type === 'Procurement') {
      setReportData(transactions.filter(t => t.type === 'Order' || t.type === 'Receipt').map(t => ({
        title: `${t.item_name} (${t.type})`,
        subtitle: `Vendor: ${t.supplier || 'N/A'} • Status: ${t.status} • ${t.created_at ? new Date(t.created_at).toLocaleDateString() : ''}`,
        badge: `Qty: ${t.quantity}`,
      })));
    } else if (type === 'Student Distribution') {
      setReportData(transactions.filter(t => t.type === 'Issue').map(t => ({
        title: `${t.recipient || 'Student'} — ${t.item_name}`,
        subtitle: `Category/Dept: ${t.department || 'General'} • ${t.created_at ? new Date(t.created_at).toLocaleDateString() : ''}`,
        badge: `Qty: ${t.quantity}`,
      })));
    } else if (type === 'Inventory Audit') {
      setReportData(inventoryItems.map(i => ({
        title: i.name,
        subtitle: `${i.category} • Min Stock: ${i.minimum_stock} ${i.unit} • Urgency: ${i.urgency}`,
        badge: `Stock: ${i.current_stock} ${i.unit}`,
      })));
    } else if (type === 'Vendor Analysis') {
      const vMap = new Map<string, { supplier: string; orders: number; orderedQty: number; receivedQty: number; completed: number }>();
      transactions.filter(t => t.type === 'Order').forEach(po => {
        const sup = po.supplier || 'Unspecified';
        const cur = vMap.get(sup) || { supplier: sup, orders: 0, orderedQty: 0, receivedQty: 0, completed: 0 };
        cur.orders++;
        cur.orderedQty += Number(po.quantity || 0);
        cur.receivedQty += Number((po as any).received_qty || 0);
        if (po.status === 'completed') cur.completed++;
        vMap.set(sup, cur);
      });
      setReportData(Array.from(vMap.values()).map(v => ({
        title: v.supplier,
        subtitle: `POs: ${v.orders} (${v.completed} completed) • Received: ${v.receivedQty}/${v.orderedQty} units`,
        badge: `Ordered: ${v.orderedQty}`,
      })));
    }
    setReportModalOpen(true);
  };

  const filteredOrders = useMemo(() => {
    return storeOrders.filter(o => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderSearch.trim()) {
        const q = orderSearch.toLowerCase();
        if (!o.id.toLowerCase().includes(q) && !(o.user_name || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [storeOrders, orderStatusFilter, orderSearch]);

  const filteredProducts = useMemo(() => {
    return storeProducts.filter(p => {
      if (productCategoryFilter !== 'all' && p.category !== productCategoryFilter) return false;
      if (productSearch.trim() && !p.name.toLowerCase().includes(productSearch.toLowerCase())) return false;
      return true;
    });
  }, [storeProducts, productCategoryFilter, productSearch]);

  const filteredInventory = useMemo(() => {
    return inventoryItems.filter(i => {
      if (auditLowStockOnly && i.current_stock > i.minimum_stock) return false;
      if (auditCategoryFilter !== 'all' && i.category !== auditCategoryFilter) return false;
      if (auditSearch.trim() && !i.name.toLowerCase().includes(auditSearch.toLowerCase())) return false;
      return true;
    });
  }, [inventoryItems, auditLowStockOnly, auditCategoryFilter, auditSearch]);

  const issueItemOptions = useMemo(() => {
    const cat = distributionForm.category.toLowerCase();
    const matched = inventoryItems.filter(i =>
      cat === 'books' ? i.category.toLowerCase().includes('book') :
      cat === 'uniforms' ? i.category.toLowerCase().includes('uniform') :
      cat === 'lab equipment' ? (i.category.toLowerCase().includes('lab') || i.category.toLowerCase().includes('science')) :
      true
    );
    return matched.length > 0 ? matched : inventoryItems;
  }, [inventoryItems, distributionForm.category]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Store Management Hub</h1>
          <p className="text-muted-foreground">Inventory control, purchase orders, vendors &amp; student resource distribution</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setScannerDialogOpen(true)}>
            <Scan className="h-4 w-4 mr-2" /> Scan Barcode
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportAuditCSV}>
            <Download className="h-4 w-4 mr-2" /> Export Audit
          </Button>
          <Button variant="outline" size="sm" onClick={() => setPurchaseOrderDialogOpen(true)}>
            <ShoppingCart className="h-4 w-4 mr-2" /> New Purchase Order
          </Button>
          <Button size="sm" onClick={() => setAddItemDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" /> Add Item
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {inventoryStats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.title}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{loading ? <Loader2 className="w-5 h-5 animate-spin" /> : stat.value}</div>
                <p className="text-xs text-muted-foreground">{stat.trend}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
        <TabsList className="grid w-full grid-cols-2 md:grid-cols-6 h-auto p-1">
          <TabsTrigger value="overview" className="py-2 text-xs">Overview &amp; Alerts</TabsTrigger>
          <TabsTrigger value="store_finance" className="py-2 text-xs">Store Finance</TabsTrigger>
          <TabsTrigger value="orders" className="py-2 text-xs">Campus Orders ({storeOrders.length})</TabsTrigger>
          <TabsTrigger value="products" className="py-2 text-xs">Store Catalog ({storeProducts.length})</TabsTrigger>
          <TabsTrigger value="inventory" className="py-2 text-xs">Inventory Audit ({inventoryItems.length})</TabsTrigger>
          <TabsTrigger value="vendors" className="py-2 text-xs">Vendors ({vendors.length})</TabsTrigger>
        </TabsList>

        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            {/* Low Stock Alerts */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-5 w-5 text-yellow-500" />
                  Low Stock Alerts
                </CardTitle>
                <Badge variant="outline">{lowStockItems.length} flagged</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {lowStockItems.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">
                    <CheckCircle className="h-8 w-8 mx-auto mb-2 text-green-500 opacity-80" />
                    All inventory items are stocked above minimum threshold.
                  </div>
                ) : lowStockItems.slice(0, 6).map((item) => {
                  const pct = item.minimum_stock > 0 ? Math.min(100, Math.round((item.current_stock / item.minimum_stock) * 100)) : 0;
                  return (
                    <div key={item.id} className="flex items-center justify-between p-3 border rounded-lg">
                      <div className="flex-1 mr-4">
                        <div className="font-medium text-sm">{item.name}</div>
                        <div className="text-xs text-muted-foreground">
                          Current: <span className="font-semibold text-destructive">{item.current_stock}</span> {item.unit} | Min: {item.minimum_stock} {item.unit}
                        </div>
                        <Progress value={pct} className="h-1.5 mt-2" />
                      </div>
                      <Button size="sm" variant="outline" onClick={() => {
                        setNewPO({ item_name: item.name, quantity: Math.max(10, item.minimum_stock * 2), supplier: vendors[0]?.name || '', category: item.category });
                        setPurchaseOrderDialogOpen(true);
                      }}>Order Now</Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Recent Distributions (Student ID Linked) */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <BookOpen className="h-5 w-5" />
                  Recent Distributions (Student ID Linked)
                </CardTitle>
                <Button size="sm" variant="ghost" onClick={() => setDistributionDialogOpen(true)}>
                  <Plus className="h-4 w-4 mr-1" /> Fast Issue
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {recentDistributions.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">No resource distributions recorded yet.</div>
                ) : recentDistributions.slice(0, 6).map((dist) => (
                  <div key={dist.id} className="flex items-center justify-between p-3 border rounded-lg">
                    <div>
                      <div className="font-medium text-sm">{(dist as any).recipient || 'Student'}</div>
                      <div className="text-xs font-medium">{dist.item_name} × {dist.quantity}</div>
                      <div className="text-xs text-muted-foreground">
                        {dist.department || 'General'} • {dist.created_at ? new Date(dist.created_at).toLocaleDateString() : 'Today'}
                      </div>
                    </div>
                    <Badge variant="default" className="capitalize text-xs">{dist.status}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {/* Purchase Orders */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Building className="h-5 w-5" />
                  Purchase Orders ({purchaseOrders.length})
                </CardTitle>
                <Button size="sm" variant="ghost" onClick={() => setPurchaseOrderDialogOpen(true)}>
                  <Plus className="h-4 w-4 mr-1" /> New PO
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {purchaseOrders.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">No purchase orders active.</div>
                ) : purchaseOrders.slice(0, 5).map((po) => (
                  <div key={po.id} className="flex items-center justify-between p-3 border rounded-lg">
                    <div>
                      <div className="font-medium text-sm">{po.item_name} × {po.quantity}</div>
                      <div className="text-xs text-muted-foreground">Vendor: {po.supplier || 'N/A'} • {po.department}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={po.status === 'completed' ? 'default' : 'secondary'} className="capitalize text-xs">
                        {po.status}{po.status === 'processing' ? ` (${(po as any).received_qty}/${po.quantity})` : ''}
                      </Badge>
                      {['pending', 'processing'].includes(po.status) && (
                        <>
                          <Button size="sm" variant="outline" onClick={async () => {
                            const left = po.quantity - ((po as any).received_qty || 0);
                            const v = await askText(`Units arrived? (up to ${left})`, { title: 'Receive delivery', inputType: 'number', defaultValue: String(left), required: true, confirmLabel: 'Record' });
                            if (!v) return;
                            const r = await db.receivePurchaseOrder(po.id, Number(v));
                            toast(r.success ? { title: r.complete ? 'Order complete' : 'Partial delivery recorded' } : { title: 'Failed', description: r.error, variant: 'destructive' });
                            if (r.success) await loadStoreData();
                          }}>Receive</Button>
                          <Button size="sm" variant="ghost" onClick={async () => {
                            const why = await askText('Cancellation reason', { title: 'Cancel PO', required: true, minLength: 3, destructive: true });
                            if (!why) return;
                            const r = await db.cancelPurchaseOrder(po.id, why);
                            toast(r.success ? { title: 'Order cancelled' } : { title: 'Failed', description: r.error, variant: 'destructive' });
                            if (r.success) await loadStoreData();
                          }}>Cancel</Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Quick Issue & Return Actions */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <QrCode className="h-5 w-5" />
                  Barcode/QR &amp; Fast Issue / Return
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="text-center p-4 border-2 border-dashed rounded-lg bg-muted/20">
                  <Button onClick={() => setScannerDialogOpen(true)}>
                    <Scan className="w-4 h-4 mr-2" /> Start Barcode / QR Scanner
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Button variant="outline" className="h-auto p-3 flex flex-col gap-1" onClick={() => { setDistributionForm({ ...distributionForm, category: 'Books', item_name: '' }); setDistributionDialogOpen(true); }}>
                    <BookOpen className="h-5 w-5 text-blue-500" />
                    <span className="text-xs font-medium">Issue Books</span>
                  </Button>
                  <Button variant="outline" className="h-auto p-3 flex flex-col gap-1" onClick={() => { setDistributionForm({ ...distributionForm, category: 'Uniforms', item_name: '' }); setDistributionDialogOpen(true); }}>
                    <Shirt className="h-5 w-5 text-indigo-500" />
                    <span className="text-xs font-medium">Issue Uniforms</span>
                  </Button>
                  <Button variant="outline" className="h-auto p-3 flex flex-col gap-1" onClick={() => { setDistributionForm({ ...distributionForm, category: 'Lab Equipment', item_name: '' }); setDistributionDialogOpen(true); }}>
                    <FlaskConical className="h-5 w-5 text-emerald-500" />
                    <span className="text-xs font-medium">Issue Lab Items</span>
                  </Button>
                  <Button variant="outline" className="h-auto p-3 flex flex-col gap-1" onClick={() => setReturnDialogOpen(true)}>
                    <Package className="h-5 w-5 text-amber-500" />
                    <span className="text-xs font-medium">Return Items</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* All 6 Store Reports */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="h-5 w-5" />
                Store Reports
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Usage Report', icon: BarChart3, color: 'text-primary' },
                  { label: 'Wastage Report', icon: AlertTriangle, color: 'text-amber-500' },
                  { label: 'Procurement', icon: ShoppingCart, color: 'text-blue-500' },
                  { label: 'Student Distribution', icon: Users, color: 'text-green-500' },
                  { label: 'Inventory Audit', icon: Package, color: 'text-purple-500' },
                  { label: 'Vendor Analysis', icon: Building, color: 'text-indigo-500' },
                ].map((r) => {
                  const Icon = r.icon;
                  return (
                    <Button key={r.label} variant="outline" className="h-auto p-4 flex flex-col gap-2" onClick={() => openReport(r.label)}>
                      <Icon className={`h-6 w-6 ${r.color}`} />
                      <span className="text-xs font-medium">{r.label}</span>
                    </Button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* CAMPUS ORDERS TAB */}
        <TabsContent value="orders" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-base">Campus Store Orders ({filteredOrders.length})</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Input placeholder="Search customer / order ID..." value={orderSearch} onChange={e => setOrderSearch(e.target.value)} className="h-8 text-xs w-48" />
                <select value={orderStatusFilter} onChange={e => setOrderStatusFilter(e.target.value)} className="h-8 px-2 border rounded-md text-xs bg-white">
                  <option value="all">All Status</option>
                  <option value="Pending">Pending</option>
                  <option value="Processing">Processing</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {filteredOrders.length === 0 ? (
                <p className="text-center py-8 text-sm text-muted-foreground">No matching store orders.</p>
              ) : filteredOrders.map((order) => (
                <div key={order.id} className="p-4 border rounded-lg space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-sm">Order #{order.id.slice(0, 8)}</span>
                      <span className="text-xs text-muted-foreground ml-2">{order.user_name} • {order.created_at ? new Date(order.created_at).toLocaleString() : ''}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-primary">₹{Number(order.total_amount).toLocaleString()}</span>
                      <Select value={order.status} onValueChange={(val) => handleUpdateOrderStatus(order.id, val)}>
                        <SelectTrigger className="w-[130px] h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Pending">Pending</SelectItem>
                          <SelectItem value="Processing">Processing</SelectItem>
                          <SelectItem value="Delivered">Delivered</SelectItem>
                          <SelectItem value="Cancelled">Cancelled</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {(Array.isArray(order.items) ? order.items : []).map((it: any, idx: number) => (
                      <Badge key={idx} variant="outline">{it.name} × {it.quantity} (₹{it.price})</Badge>
                    ))}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* STORE CATALOG TAB */}
        <TabsContent value="products" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-base">Store Product Catalog ({filteredProducts.length})</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Input placeholder="Search products..." value={productSearch} onChange={e => setProductSearch(e.target.value)} className="h-8 text-xs w-44" />
                <select value={productCategoryFilter} onChange={e => setProductCategoryFilter(e.target.value)} className="h-8 px-2 border rounded-md text-xs bg-white">
                  <option value="all">All Categories</option>
                  {Array.from(new Set(storeProducts.map(p => p.category).filter(Boolean))).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <Button size="sm" onClick={openAddProductModal} className="h-8 text-xs">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Product
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProducts.map((prod) => (
                <div key={prod.id} className="p-4 border rounded-lg flex flex-col justify-between space-y-3">
                  <div>
                    {prod.image_url && !prod.image_url.includes('placeholder.svg') && (
                      <div className="mb-3 h-36 w-full overflow-hidden rounded-lg border bg-slate-50">
                        <img
                          src={prod.image_url}
                          alt={prod.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="flex justify-between items-center">
                      <Badge variant="outline" className="text-xs">{prod.category}</Badge>
                      <span className={`text-xs font-semibold ${prod.stock <= 0 ? 'text-destructive' : 'text-emerald-600'}`}>
                        {prod.stock <= 0 ? 'Out of Stock' : `${prod.stock} in stock`}
                      </span>
                    </div>
                    <h4 className="font-semibold text-sm mt-1">{prod.name}</h4>
                    <div className="text-lg font-bold mt-1">₹{Number(prod.price).toLocaleString()}</div>
                    {prod.description && <p className="text-xs text-muted-foreground mt-1">{prod.description}</p>}
                  </div>
                  <div className="border-t pt-2 flex items-center justify-between">
                    <div className="flex gap-1">
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={prod.stock <= 0} onClick={() => handleAdjustProductStock(prod.id, prod.stock, -10)}>-10</Button>
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => handleAdjustProductStock(prod.id, prod.stock, 10)}>+10</Button>
                    </div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => openEditProductModal(prod)}><Pencil className="w-3.5 h-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-rose-600" onClick={() => handleDeleteProduct(prod)}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* INVENTORY AUDIT TAB */}
        <TabsContent value="inventory" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-base">Inventory Audit ({filteredInventory.length} items)</CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Input placeholder="Search item..." value={auditSearch} onChange={e => setAuditSearch(e.target.value)} className="h-8 text-xs w-40" />
                <select value={auditCategoryFilter} onChange={e => setAuditCategoryFilter(e.target.value)} className="h-8 px-2 border rounded-md text-xs bg-white">
                  <option value="all">All Categories</option>
                  {Array.from(new Set(inventoryItems.map(i => i.category).filter(Boolean))).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <Button size="sm" variant={auditLowStockOnly ? 'default' : 'outline'} onClick={() => setAuditLowStockOnly(!auditLowStockOnly)} className="h-8 text-xs">
                  Low Stock Only
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setWastageForm({ item_name: inventoryItems[0]?.name || '', quantity: 1, reason: '' }); setWastageDialogOpen(true); }} className="h-8 text-xs">
                  Log Wastage
                </Button>
                <Button size="sm" variant="outline" onClick={handleExportAuditCSV} className="h-8 text-xs">
                  <Download className="h-3.5 w-3.5 mr-1" /> CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="uppercase bg-muted/50 text-muted-foreground text-[10px]">
                  <tr>
                    <th className="p-3">Item Name</th>
                    <th className="p-3">Category</th>
                    <th className="p-3 text-right">Current Stock</th>
                    <th className="p-3 text-right">Min Stock</th>
                    <th className="p-3">Unit</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredInventory.map((item) => {
                    const isLow = item.current_stock <= item.minimum_stock;
                    return (
                      <tr key={item.id} className="hover:bg-muted/30">
                        <td className="p-3 font-medium">{item.name}</td>
                        <td className="p-3 text-muted-foreground">{item.category}</td>
                        <td className={`p-3 text-right font-bold ${isLow ? 'text-destructive' : ''}`}>{item.current_stock}</td>
                        <td className="p-3 text-right">{item.minimum_stock}</td>
                        <td className="p-3">{item.unit}</td>
                        <td className="p-3"><Badge variant={isLow ? 'destructive' : 'outline'} className="text-[10px]">{isLow ? 'Low Stock' : 'Adequate'}</Badge></td>
                        <td className="p-3 text-right">
                          <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => handleEditMinStock(item)}>Set Min</Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* STORE FINANCE TAB */}
        <TabsContent value="store_finance" className="space-y-4">
          <StoreFinanceSection
            ledger={storeFinanceLedger}
            products={storeProducts}
            orders={storeOrders}
            vendors={vendors}
            onLedgerChange={setStoreFinanceLedger}
          />
        </TabsContent>

        {/* VENDORS TAB */}
        <TabsContent value="vendors" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Vendor Directory ({vendors.length})</CardTitle>
              <Button size="sm" onClick={() => openVendorModal()} className="h-8 text-xs">
                <Plus className="h-3.5 w-3.5 mr-1" /> Add Vendor
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {vendors.length === 0 ? (
                <p className="col-span-2 text-center py-6 text-muted-foreground">No vendors saved yet.</p>
              ) : vendors.map(v => {
                const vendorPOs = purchaseOrders.filter(po => (po.supplier || '').toLowerCase() === v.name.toLowerCase());
                return (
                  <div key={v.id} className="border rounded-lg p-3 flex justify-between items-start">
                    <div className="space-y-0.5">
                      <div className="font-bold text-sm">{v.name} <Badge variant="outline" className="ml-1 text-[10px]">{v.category || 'General'}</Badge></div>
                      <div className="text-muted-foreground">Contact: {v.contact_person || '—'} • {v.phone || '—'} • {v.email || '—'}</div>
                      <div className="text-muted-foreground">POs placed: {vendorPOs.length}</div>
                    </div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => openVendorModal(v)}><Pencil className="w-3.5 h-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-rose-600" onClick={() => handleDeleteVendor(v.id)}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add Inventory Item Dialog */}
      <Dialog open={addItemDialogOpen} onOpenChange={setAddItemDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Inventory Item</DialogTitle></DialogHeader>
          <form onSubmit={handleAddItem} className="space-y-3 text-xs">
            <div><Label>Item Name *</Label><Input required value={newItem.name} onChange={e => setNewItem({ ...newItem, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <Select value={newItem.category} onValueChange={v => setNewItem({ ...newItem, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Books">Books &amp; Manuals</SelectItem>
                    <SelectItem value="Uniform">Uniforms &amp; Apparel</SelectItem>
                    <SelectItem value="Science Lab">Science Lab Equipment</SelectItem>
                    <SelectItem value="Stationery">Stationery</SelectItem>
                    <SelectItem value="Sports">Sports Equipment</SelectItem>
                    <SelectItem value="IT">IT Hardware &amp; Tech</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Unit *</Label><Input required placeholder="e.g., Units, Boxes, Packs" value={newItem.unit} onChange={e => setNewItem({ ...newItem, unit: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Initial Stock</Label><Input type="number" min="0" required placeholder="0" value={newItem.current_stock} onChange={e => setNewItem({ ...newItem, current_stock: e.target.value })} /></div>
              <div><Label>Minimum Stock Alert</Label><Input type="number" min="1" required placeholder="10" value={newItem.minimum_stock} onChange={e => setNewItem({ ...newItem, minimum_stock: e.target.value })} /></div>
            </div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setAddItemDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Save Item</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Purchase Order Dialog */}
      <Dialog open={purchaseOrderDialogOpen} onOpenChange={setPurchaseOrderDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create Purchase Order</DialogTitle></DialogHeader>
          <form onSubmit={handleCreatePO} className="space-y-3 text-xs">
            <div>
              <Label>Inventory Item *</Label>
              <select required value={newPO.item_name} onChange={e => {
                const it = inventoryItems.find(x => x.name === e.target.value);
                setNewPO({ ...newPO, item_name: e.target.value, category: it?.category || newPO.category });
              }} className="w-full h-9 px-2 border rounded-md bg-white">
                <option value="">Select inventory item...</option>
                {inventoryItems.map(i => <option key={i.id} value={i.name}>{i.name} (Stock: {i.current_stock})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Quantity *</Label><Input type="number" min="1" required placeholder="Quantity" value={newPO.quantity} onChange={e => setNewPO({ ...newPO, quantity: e.target.value })} /></div>
              <div>
                <Label>Vendor / Supplier *</Label>
                {vendors.length > 0 ? (
                  <select required value={newPO.supplier} onChange={e => setNewPO({ ...newPO, supplier: e.target.value })} className="w-full h-9 px-2 border rounded-md bg-white">
                    <option value="">Select vendor...</option>
                    {vendors.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}
                  </select>
                ) : (
                  <Input required placeholder="Enter supplier name" value={newPO.supplier} onChange={e => setNewPO({ ...newPO, supplier: e.target.value })} />
                )}
              </div>
            </div>
            <div><Label>Department / Category</Label><Input value={newPO.category} onChange={e => setNewPO({ ...newPO, category: e.target.value })} /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setPurchaseOrderDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Submit PO</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Issue Item Distribution Dialog */}
      <Dialog open={distributionDialogOpen} onOpenChange={setDistributionDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Issue {distributionForm.category} to Student</DialogTitle></DialogHeader>
          <form onSubmit={handleDistributeItem} className="space-y-3 text-xs">
            <div>
              <Label>Inventory Item *</Label>
              <select required value={distributionForm.item_name} onChange={e => setDistributionForm({ ...distributionForm, item_name: e.target.value })} className="w-full h-9 px-2 border rounded-md bg-white">
                <option value="">Select item...</option>
                {issueItemOptions.map(i => (
                  <option key={i.id} value={i.name} disabled={i.current_stock <= 0}>
                    {i.name} ({i.current_stock} {i.unit} available)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Recipient Student (Student ID Linked) *</Label>
              <StudentSearchSelect
                placeholder="Search by Student ID or Name..."
                onSelect={(st) => st && setDistributionForm(prev => ({ ...prev, student_name: `${st.name} (${st.student_id || st.roll_number || 'STU'})` }))}
              />
              {distributionForm.student_name && <p className="text-xs text-primary font-semibold mt-1">{distributionForm.student_name}</p>}
            </div>
            <div><Label>Quantity *</Label><Input type="number" min="1" required placeholder="Quantity" value={distributionForm.quantity} onChange={e => setDistributionForm({ ...distributionForm, quantity: e.target.value })} /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setDistributionDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Issue &amp; Deduct Stock</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Return Item Dialog */}
      <Dialog open={returnDialogOpen} onOpenChange={setReturnDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Return Item to Stock</DialogTitle></DialogHeader>
          <form onSubmit={handleReturnItem} className="space-y-3 text-xs">
            {activeHoldings.length > 0 && (
              <div>
                <Label>Quick-Pick Active Issue</Label>
                <select
                  onChange={(e) => {
                    const h = activeHoldings[Number(e.target.value)];
                    if (h) setReturnForm(prev => ({ ...prev, item_name: h.item_name, student_name: h.recipient, quantity: 1 }));
                  }}
                  className="w-full h-9 px-2 border rounded-md bg-white"
                  defaultValue=""
                >
                  <option value="">-- Select an active issued record --</option>
                  {activeHoldings.map((h, idx) => (
                    <option key={idx} value={idx}>{h.item_name} — {h.recipient} (Held: {h.held})</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <Label>Item Name *</Label>
              <select required value={returnForm.item_name} onChange={e => setReturnForm({ ...returnForm, item_name: e.target.value })} className="w-full h-9 px-2 border rounded-md bg-white">
                <option value="">Select item...</option>
                {inventoryItems.map(i => <option key={i.id} value={i.name}>{i.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Returned By *</Label><Input required value={returnForm.student_name} onChange={e => setReturnForm({ ...returnForm, student_name: e.target.value })} /></div>
              <div><Label>Quantity *</Label><Input type="number" min="1" required placeholder="Quantity" value={returnForm.quantity} onChange={e => setReturnForm({ ...returnForm, quantity: e.target.value })} /></div>
            </div>
            <div><Label>Reason</Label><Input value={returnForm.reason} onChange={e => setReturnForm({ ...returnForm, reason: e.target.value })} /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setReturnDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Restock Item</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Wastage Dialog */}
      <Dialog open={wastageDialogOpen} onOpenChange={setWastageDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Log Wastage / Damaged Stock</DialogTitle></DialogHeader>
          <form onSubmit={handleLogWastage} className="space-y-3 text-xs">
            <div>
              <Label>Item *</Label>
              <select required value={wastageForm.item_name} onChange={e => setWastageForm({ ...wastageForm, item_name: e.target.value })} className="w-full h-9 px-2 border rounded-md bg-white">
                {inventoryItems.map(i => <option key={i.id} value={i.name}>{i.name} (Stock: {i.current_stock})</option>)}
              </select>
            </div>
            <div><Label>Quantity Lost/Damaged *</Label><Input type="number" min="1" required placeholder="Quantity" value={wastageForm.quantity} onChange={e => setWastageForm({ ...wastageForm, quantity: e.target.value })} /></div>
            <div><Label>Reason *</Label><Input required placeholder="Damaged / Expired / Broken" value={wastageForm.reason} onChange={e => setWastageForm({ ...wastageForm, reason: e.target.value })} /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setWastageDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Log Wastage</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Barcode / QR Scanner Dialog */}
      <Dialog open={scannerDialogOpen} onOpenChange={setScannerDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Scan className="h-5 w-5" /> Barcode / QR Scanner</DialogTitle></DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={scannerAction === 'issue' ? 'default' : 'outline'} onClick={() => setScannerAction('issue')}>Quick Issue</Button>
              <Button type="button" size="sm" variant={scannerAction === 'return' ? 'default' : 'outline'} onClick={() => setScannerAction('return')}>Quick Return</Button>
            </div>
            <div className="flex gap-2">
              <Input placeholder="Scan or enter item code / name..." value={scannedBarcode} onChange={e => setScannedBarcode(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleBarcodeLookup()} />
              <Button onClick={handleBarcodeLookup}>Lookup</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Report Modal */}
      <Dialog open={reportModalOpen} onOpenChange={setReportModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{reportTitle}</DialogTitle></DialogHeader>
          <div className="max-h-[360px] overflow-y-auto space-y-2">
            {reportData.length === 0 ? (
              <p className="text-center py-8 text-sm text-muted-foreground">No records found for {reportTitle}.</p>
            ) : reportData.map((row: any, idx: number) => (
              <div key={idx} className="p-3 border rounded-lg flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold">{row.title}</div>
                  <div className="text-muted-foreground">{row.subtitle}</div>
                </div>
                <Badge variant="outline">{row.badge}</Badge>
              </div>
            ))}
          </div>
          <DialogFooter>
            {reportData.length > 0 && (
              <Button variant="outline" onClick={() => downloadCsv(`${reportTitle.replace(/\s+/g, '_')}.csv`, ['Title', 'Details', 'Metric'], reportData.map(r => [r.title, r.subtitle, r.badge]))}>
                <Download className="w-4 h-4 mr-1.5" /> Export CSV
              </Button>
            )}
            <Button onClick={() => setReportModalOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add/Edit Store Product Dialog */}
      <Dialog open={addStoreProductDialogOpen} onOpenChange={setAddStoreProductDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingProduct ? 'Edit Store Product' : 'Add New Store Product'}</DialogTitle></DialogHeader>
          <form onSubmit={handleSaveStoreProduct} className="space-y-3 text-xs">
            <div><Label>Product Name *</Label><Input required value={newStoreProduct.name} onChange={e => setNewStoreProduct({ ...newStoreProduct, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <Select value={newStoreProduct.category} onValueChange={v => setNewStoreProduct({ ...newStoreProduct, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Uniform & Apparel">Uniform &amp; Apparel</SelectItem>
                    <SelectItem value="Clinical Equipment">Clinical Equipment</SelectItem>
                    <SelectItem value="Diagnostics & Electronics">Diagnostics &amp; Electronics</SelectItem>
                    <SelectItem value="Textbooks & Records">Textbooks &amp; Records</SelectItem>
                    <SelectItem value="Stationery">Stationery</SelectItem>
                    <SelectItem value="Consumables">Consumables</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Price (₹) *</Label><Input type="number" min="1" required placeholder="Price" value={newStoreProduct.price} onChange={e => setNewStoreProduct({ ...newStoreProduct, price: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Stock *</Label><Input type="number" min="0" required placeholder="0" value={newStoreProduct.stock} onChange={e => setNewStoreProduct({ ...newStoreProduct, stock: e.target.value })} /></div>
              <div><Label>Description</Label><Input value={newStoreProduct.description} onChange={e => setNewStoreProduct({ ...newStoreProduct, description: e.target.value })} /></div>
            </div>
            <StoreProductImageUpload
              existingImageUrl={newStoreProduct.image_url}
              selectedFile={productImageFile}
              onFileSelect={setProductImageFile}
              onRemoveImage={() => setNewStoreProduct({ ...newStoreProduct, image_url: '' })}
              onValidationError={(msg) => toast({ title: 'Invalid Image', description: msg, variant: 'destructive' })}
            />
            <DialogFooter><Button type="button" variant="outline" onClick={() => setAddStoreProductDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={submitting}>{editingProduct ? 'Save Changes' : 'Publish Product'}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add/Edit Vendor Dialog */}
      <Dialog open={vendorDialogOpen} onOpenChange={setVendorDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingVendor ? 'Edit Vendor' : 'Add Vendor'}</DialogTitle></DialogHeader>
          <form onSubmit={handleSaveVendor} className="space-y-3 text-xs">
            <div><Label>Vendor Name *</Label><Input required value={vendorForm.name} onChange={e => setVendorForm({ ...vendorForm, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Contact Person</Label><Input value={vendorForm.contact_person} onChange={e => setVendorForm({ ...vendorForm, contact_person: e.target.value })} /></div>
              <div><Label>Category</Label><Input value={vendorForm.category} onChange={e => setVendorForm({ ...vendorForm, category: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Phone</Label><Input value={vendorForm.phone} onChange={e => setVendorForm({ ...vendorForm, phone: e.target.value })} /></div>
              <div><Label>Email</Label><Input type="email" value={vendorForm.email} onChange={e => setVendorForm({ ...vendorForm, email: e.target.value })} /></div>
            </div>
            <div><Label>Notes</Label><Input value={vendorForm.notes} onChange={e => setVendorForm({ ...vendorForm, notes: e.target.value })} /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setVendorDialogOpen(false)}>Cancel</Button><Button type="submit">Save Vendor</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
