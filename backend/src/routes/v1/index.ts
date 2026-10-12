import { Router } from 'express';
import healthRoutes from './health.routes';
import authRoutes from './auth.routes';
import tenantRoutes from './tenant.routes';
import superAdminRoutes from './super-admin.routes';
import customerRoutes from './customer.routes';
import supplierRoutes from './supplier.routes';
import categoryRoutes from './category.routes';
import unitRoutes from './unit.routes';
import productRoutes from './product.routes';
import warehouseRoutes from './warehouse.routes';
import inventoryRoutes from './inventory.routes';
import salesOrderRoutes from './sales-order.routes';
import salesInvoiceRoutes from './sales-invoice.routes';
import customerPaymentRoutes from './customer-payment.routes';
import taxRoutes from './tax.routes';
import purchaseOrderRoutes from './purchase-order.routes';

const router = Router();

// Mount V1 Subroutes
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/tenant', tenantRoutes);
router.use('/super-admin', superAdminRoutes);
router.use('/customers', customerRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/product-categories', categoryRoutes);
router.use('/units', unitRoutes);
router.use('/products', productRoutes);
router.use('/warehouses', warehouseRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/sales-orders', salesOrderRoutes);
router.use('/invoices', salesInvoiceRoutes);
router.use('/payments', customerPaymentRoutes);
router.use('/tax', taxRoutes);
router.use('/purchase-orders', purchaseOrderRoutes);

export default router;
