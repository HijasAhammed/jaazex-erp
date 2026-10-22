import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { SeedService } from '../src/services/seed.service';
import { TokenService } from '../src/services/token.service';
import { PasswordService } from '../src/services/password.service';
import { createTestPassword } from './helpers/fixtures';
import * as stockWrites from '../src/services/stock-write.service';

const app = createApp();
let a: any, b: any, token: string, foreignToken: string, readerToken: string;
async function tenant() {
  const key = randomUUID();
  const company = await prisma.company.create({ data: { companyCode: `GRN-${key}`, name: 'Disposable GRN company', country: 'INDIA', currency: 'INR' } });
  const plan = await prisma.plan.findUniqueOrThrow({ where: { code: 'ENTERPRISE' } });
  await prisma.companySubscription.create({ data: { companyId: company.id, planId: plan.id, status: 'ACTIVE' } });
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'COMPANY_ADMIN' } });
  const user = await prisma.user.create({ data: { companyId: company.id, roleId: role.id,
    email: `${key}@example.test`, fullName: 'Disposable GRN operator', passwordHash: await PasswordService.hash(createTestPassword()), status: 'ACTIVE' } });
  const supplier = await prisma.supplier.create({ data: { companyId: company.id, supplierCode: 'GRN-SUP', name: 'Disposable supplier' } });
  const warehouse = await prisma.warehouse.create({ data: { companyId: company.id, warehouseCode: 'GRN-WH', name: 'Disposable warehouse', isActive: true } });
  const category = await prisma.productCategory.create({ data: { companyId: company.id, code: 'GRN-CAT', name: 'GRN products' } });
  const unit = await prisma.unitOfMeasure.create({ data: { companyId: company.id, code: 'GRN-UNIT', name: 'Pieces', symbol: 'pcs' } });
  return { company, user, supplier, warehouse, category, unit };
}
async function order(quantity = '2', total = '18.00', owner = a, status = 'CONFIRMED', tracked = true) {
  const product = await prisma.product.create({ data: { companyId: owner.company.id, sku: randomUUID(), name: 'Disposable receiving product',
    categoryId: owner.category.id, unitId: owner.unit.id, sellingPrice: 12, purchasePrice: 9, isStockTracked: tracked } });
  return prisma.purchaseOrder.create({ data: { companyId: owner.company.id, supplierId: owner.supplier.id,
    poNumber: `GRN-TEST-${randomUUID()}`, currency: 'INR', status, createdByUserId: owner.user.id,
    subtotal: total, totalAmount: total, lines: { create: { productId: product.id, quantity, unitPrice: 9, lineTotal: total } } }, include: { lines: true } });
}
function payload(po: any, quantity = '1', cost = '9.0000', warehouseId = a.warehouse.id) {
  return { requestId: randomUUID(), warehouseId, lines: [{ purchaseOrderLineId: po.lines[0].id,
    productId: po.lines[0].productId, quantity, unitCost: cost }] };
}
const post = (po: any, body: any, auth = token) => request(app).post(`/api/v1/purchase-orders/${po.id}/receipts`).set('Authorization', `Bearer ${auth}`).send(body);
const get = (po: any, auth = token) => request(app).get(`/api/v1/purchase-orders/${po.id}/receipts`).set('Authorization', `Bearer ${auth}`);
async function stock(po: any) { return prisma.inventoryStock.findMany({ where: { companyId: po.companyId, productId: po.lines[0].productId } }); }

beforeAll(async () => {
  await SeedService.seedAll(); a = await tenant(); b = await tenant();
  token = TokenService.generateAuthTokens(a.user.id, a.company.id, 'COMPANY_ADMIN').tokens.accessToken;
  foreignToken = TokenService.generateAuthTokens(b.user.id, b.company.id, 'COMPANY_ADMIN').tokens.accessToken;
  const role = await prisma.role.create({ data: { name: `GRN-READER-${randomUUID()}` } });
  const permissions = await prisma.permission.findMany({ where: { name: { in: ['purchase_orders.read', 'inventory.read'] } } });
  await prisma.rolePermission.createMany({ data: permissions.map(p => ({ roleId: role.id, permissionId: p.id })) });
  const reader = await prisma.user.create({ data: { companyId: a.company.id, roleId: role.id, email: `${randomUUID()}@example.test`, fullName: 'GRN reader', passwordHash: a.user.passwordHash } });
  readerToken = TokenService.generateAuthTokens(reader.id, a.company.id, role.name).tokens.accessToken;
});

describe('Transactional PO goods receiving (disposable PostgreSQL only)', () => {
  it('fully receives, updates stock/status and links ledger/audit records', async () => {
    const po = await order(); const res = await post(po, payload(po, '2'));
    expect(res.status).toBe(201); expect(res.body.data.replayed).toBe(false);
    const receipt = res.body.data.receipt;
    expect(receipt.status).toBe('COMPLETED'); expect(receipt.payloadHash).toBeUndefined();
    expect(receipt.lines[0].receivedQuantity).toBe('2');
    const rows = await stock(po); expect(rows).toHaveLength(1); expect(rows[0].quantity.toString()).toBe('2');
    expect(rows[0].averageCost.toString()).toBe('9');
    expect(await prisma.stockMovement.count({ where: { referenceType: 'GOODS_RECEIPT', referenceId: receipt.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { companyId: a.company.id, event: 'GOODS_RECEIPT_COMPLETED', details: { path: ['receiptId'], equals: receipt.id } } })).toBe(1);
    const read = await get(po); expect(read.status).toBe(200); expect(read.body.data.status).toBe('RECEIVED');
    expect(read.body.data.lines[0].remainingQuantity).toBe('0.0000');
  });
  it('supports partial then complete receipts and reports exact remaining quantities', async () => {
    const po = await order('3', '27.00');
    expect((await get(po)).body.data.receipts).toHaveLength(0);
    expect((await post(po, payload(po, '1'))).status).toBe(201);
    let read = await get(po); expect(read.body.data.status).toBe('PARTIALLY_RECEIVED');
    expect(read.body.data.lines[0].remainingQuantity).toBe('2.0000');
    expect((await post(po, payload(po, '2'))).status).toBe(201);
    read = await get(po); expect(read.body.data.status).toBe('RECEIVED'); expect(read.body.data.receipts).toHaveLength(2);
    expect(read.body.data.lines[0].receivedQuantity).toBe('3.0000');
  });
  it('rejects over-receipt without creating any stock or GRN', async () => {
    const po = await order(); const res = await post(po, payload(po, '2.0001'));
    expect(res.status).toBe(400); expect(res.body.error.code).toBe('OVER_RECEIPT');
    expect(await stock(po)).toHaveLength(0); expect((await get(po)).body.data.receipts).toHaveLength(0);
  });
  it('replays a completed request after full receipt and normalizes decimal payloads', async () => {
    const po = await order('1', '9.00'); const body = payload(po);
    const first = await post(po, body);
    const retry = await post(po, { ...body, requestId: body.requestId.toUpperCase(), lines: [{ ...body.lines[0], quantity: '1.0000', unitCost: '9' }] });
    expect(retry.status).toBe(200); expect(retry.body.data.replayed).toBe(true);
    expect(retry.body.data.receipt.id).toBe(first.body.data.receipt.id);
    expect((await stock(po))[0].quantity.toString()).toBe('1');
    expect((await get(po)).body.data.receipts).toHaveLength(1);
  });
  it('rejects reuse of a tenant request ID with conflicting payload or another PO', async () => {
    const po = await order(); const body = payload(po); expect((await post(po, body)).status).toBe(201);
    expect((await post(po, { ...body, notes: 'different' })).status).toBe(409);
    const another = await order(); expect((await post(another, { ...payload(another), requestId: body.requestId })).status).toBe(409);
    expect((await stock(po))[0].quantity.toString()).toBe('1');
  });
  it('serializes concurrent partial receipts and handles initially absent stock rows', async () => {
    const po = await order();
    const results = await Promise.all([post(po, payload(po)), post(po, payload(po))]);
    expect(results.map(r => r.status)).toEqual([201, 201]);
    const rows = await stock(po); expect(rows).toHaveLength(1); expect(rows[0].quantity.toString()).toBe('2');
    const moves = await prisma.stockMovement.findMany({ where: { companyId: a.company.id, productId: po.lines[0].productId }, orderBy: { createdAt: 'asc' } });
    expect(moves.map(m => m.balanceAfter.toString())).toEqual(['1', '2']);
  });
  it('serializes concurrent duplicate requests and rejects competing full receipts', async () => {
    const po = await order('1', '9.00'); const body = payload(po);
    const duplicate = await Promise.all([post(po, body), post(po, body)]);
    expect(duplicate.map(r => r.status).sort()).toEqual([200, 201]);
    const other = await order('1', '9.00');
    const competing = await Promise.all([post(other, payload(other)), post(other, payload(other))]);
    expect(competing.map(r => r.status).sort()).toEqual([201, 400]);
    expect((await stock(other))[0].quantity.toString()).toBe('1');
  });
  it('shares locking with standalone inventory receipts without lost updates', async () => {
    const po = await order('1', '9.00');
    const result = await Promise.all([post(po, payload(po)), request(app).post('/api/v1/inventory/receipt')
      .set('Authorization', `Bearer ${token}`).send({ productId: po.lines[0].productId, warehouseId: a.warehouse.id, quantity: 1, unitCost: 3 })]);
    expect(result.every(r => r.status === 201)).toBe(true);
    const rows = await stock(po); expect(rows).toHaveLength(1); expect(rows[0].quantity.toString()).toBe('2');
    expect(rows[0].averageCost.toString()).toBe('6');
  });
  it('calculates moving-average costs precisely with four-decimal PO unit costs', async () => {
    const po = await order('3', '1.00');
    await prisma.inventoryStock.create({ data: { companyId: a.company.id, productId: po.lines[0].productId,
      warehouseId: a.warehouse.id, quantity: '1', averageCost: '0.1000' } });
    const res = await post(po, payload(po, '2', '0.3333')); expect(res.status).toBe(201);
    expect(res.body.data.receipt.lines[0].lineTotal).toBe('0.67');
    expect((await stock(po))[0].averageCost.toFixed(4)).toBe('0.2555');
    expect((await get(po)).body.data.lines[0].unitCost).toBe('0.3333');
  });
  it('shares locking with stock issues and distinct POs for the same product', async () => {
    const po = await order('1', '9.00');
    await prisma.inventoryStock.create({ data: { companyId: a.company.id, productId: po.lines[0].productId, warehouseId: a.warehouse.id, quantity: 5, averageCost: 9 } });
    const second = await prisma.purchaseOrder.create({ data: { companyId: a.company.id, supplierId: a.supplier.id,
      poNumber: `GRN-SECOND-${randomUUID()}`, status: 'CONFIRMED', currency: 'INR', createdByUserId: a.user.id,
      lines: { create: { productId: po.lines[0].productId, quantity: 1, unitPrice: 9, lineTotal: 9 } } }, include: { lines: true } });
    const results = await Promise.all([post(po, payload(po)), post(second, payload(second)),
      request(app).post('/api/v1/inventory/issue').set('Authorization', `Bearer ${token}`)
        .send({ productId: po.lines[0].productId, warehouseId: a.warehouse.id, quantity: 1 })]);
    expect(results.map(row => row.status)).toEqual([201, 201, 201]);
    expect((await stock(po))[0].quantity.toString()).toBe('6');
    expect(await prisma.stockMovement.count({ where: { companyId: a.company.id, productId: po.lines[0].productId } })).toBe(3);
  });
  it('tracks multiple PO lines separately and ignores non-completed GRNs', async () => {
    const po = await order(); const another = await order();
    const secondLine = await prisma.purchaseOrderLine.create({ data: { purchaseOrderId: po.id, productId: another.lines[0].productId, quantity: 1, unitPrice: 9, lineTotal: 9 } });
    await prisma.goodsReceipt.create({ data: { companyId: a.company.id, purchaseOrderId: po.id, warehouseId: a.warehouse.id,
      grnNumber: `IGNORED-${randomUUID()}`, receivedByUserId: a.user.id, status: 'CANCELLED',
      lines: { create: { purchaseOrderLineId: po.lines[0].id, productId: po.lines[0].productId, orderedQuantity: 2, receivedQuantity: 99, unitCost: 9, lineTotal: 891 } } } });
    const body = payload(po, '2');
    body.lines.push({ purchaseOrderLineId: secondLine.id, productId: secondLine.productId, quantity: '1', unitCost: '9' });
    expect((await post(po, body)).status).toBe(201);
    const read = await get(po); expect(read.body.data.status).toBe('RECEIVED');
    expect(read.body.data.lines.every((line: any) => line.remainingQuantity === '0.0000')).toBe(true);
    expect((await post(po, { ...body, lines: [...body.lines].reverse() })).status).toBe(200);
  });
  it('rolls back stock, status and audits when the final transactional audit fails', async () => {
    const po = await order('1', '9.00'); const body = payload(po);
    // Inject a real database audit failure, without mocking Prisma's transaction proxy.
    const constraint = `grn_test_audit_${randomUUID().replace(/-/g, '_')}`;
    await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" ADD CONSTRAINT "${constraint}" CHECK ("event" <> 'GOODS_RECEIPT_COMPLETED' OR "details"->>'purchaseOrderId' <> '${po.id}') NOT VALID`);
    try { expect((await post(po, body)).status).toBe(500); }
    finally { await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" DROP CONSTRAINT "${constraint}"`); }
    expect(await stock(po)).toHaveLength(0);
    expect(await prisma.stockMovement.count({ where: { companyId: a.company.id, productId: po.lines[0].productId } })).toBe(0);
    expect((await get(po)).body.data.status).toBe('CONFIRMED');
    expect(await prisma.auditLog.count({ where: { companyId: a.company.id, details: { path: ['purchaseOrderId'], equals: po.id } } })).toBe(0);
  });
  it('isolates PO, warehouse, line and idempotency identities across tenants', async () => {
    const po = await order(); const other = await order('2', '18.00', b);
    expect((await get(po, foreignToken)).status).toBe(404);
    expect((await post(po, payload(po), foreignToken)).status).toBe(404);
    expect((await post(po, payload(po, '1', '9', b.warehouse.id))).status).toBe(404);
    const body = payload(po); body.lines[0].purchaseOrderLineId = other.lines[0].id;
    expect((await post(po, body)).status).toBe(400);
    const valid = payload(po); expect((await post(po, valid)).status).toBe(201);
    const independent = { ...payload(other, '1', '9', b.warehouse.id), requestId: valid.requestId };
    expect((await post(other, independent, foreignToken)).status).toBe(201);
    expect((await get(other, foreignToken)).body.data.receipts[0].grnNumber).toBe('JZX-GRN-000001');
  });
  it('rejects invalid warehouses, mismatched products, costs, duplicate lines and quantities', async () => {
    const po = await order();
    const inactive = await prisma.warehouse.create({ data: { companyId: a.company.id, warehouseCode: randomUUID(), name: 'Inactive', isActive: false } });
    for (const warehouseId of [inactive.id, randomUUID()]) expect((await post(po, payload(po, '1', '9', warehouseId))).status).toBe(404);
    for (const quantity of ['0', '-1', '1.00001', '1e2']) expect((await post(po, payload(po, quantity))).status).toBe(400);
    expect((await post(po, payload(po, '1', '8.9999'))).body.error.code).toBe('RECEIPT_COST_MISMATCH');
    const body = payload(po); body.lines[0].productId = randomUUID(); expect((await post(po, body)).status).toBe(400);
    const duplicate = payload(po); duplicate.lines.push(duplicate.lines[0]); expect((await post(po, duplicate)).status).toBe(400);
    expect(await stock(po)).toHaveLength(0);
  });
  it.each(['DRAFT', 'RECEIVED', 'CLOSED', 'CANCELLED'])('does not receive %s POs', async status => {
    const po = await order('2', '18.00', a, status);
    expect((await post(po, payload(po))).body.error.code).toBe('ORDER_NOT_RECEIVABLE');
    expect(await stock(po)).toHaveLength(0);
  });
  it('requires authentication, purchasing/inventory permissions and module entitlement', async () => {
    const po = await order();
    expect((await request(app).post(`/api/v1/purchase-orders/${po.id}/receipts`).send(payload(po))).status).toBe(401);
    expect((await post(po, payload(po), readerToken)).status).toBe(403);
    expect((await get(po, readerToken)).status).toBe(200);
    const module = await prisma.module.findUniqueOrThrow({ where: { code: 'inventory' } });
    const override = await prisma.companyModuleOverride.create({ data: { companyId: a.company.id, moduleId: module.id, enabled: false } });
    try { expect((await post(po, payload(po))).status).toBe(403); }
    finally { await prisma.companyModuleOverride.delete({ where: { id: override.id } }); }
  });
  it('rolls back header, lines, stock, movements and sequence on a failure after stock writes', async () => {
    const po = await order(); const body = payload(po);
    const beforeSequence = await prisma.tenantSequence.findMany({ where: { companyId: a.company.id } });
    const original = stockWrites.receiveStock;
    const fault = vi.spyOn(stockWrites, 'receiveStock').mockImplementationOnce(async (...args) => {
      await original(...args); throw new Error('Injected disposable transaction failure');
    });
    try { expect((await post(po, body)).status).toBe(500); } finally { fault.mockRestore(); }
    expect(await stock(po)).toHaveLength(0);
    expect(await prisma.stockMovement.count({ where: { companyId: a.company.id, productId: po.lines[0].productId } })).toBe(0);
    expect((await get(po)).body.data.receipts).toHaveLength(0);
    expect((await get(po)).body.data.status).toBe('CONFIRMED');
    expect(await prisma.tenantSequence.findMany({ where: { companyId: a.company.id } })).toEqual(beforeSequence);
    expect((await post(po, body)).status).toBe(201);
  });
  it('records non-stock product receipts without creating stock movements', async () => {
    const po = await order('1', '9.00', a, 'CONFIRMED', false);
    expect((await post(po, payload(po))).status).toBe(201); expect(await stock(po)).toHaveLength(0);
    expect((await get(po)).body.data.status).toBe('RECEIVED');
  });
  it('enforces stock balance uniqueness including the default null location', async () => {
    const po = await order();
    await prisma.inventoryStock.create({ data: { companyId: a.company.id, productId: po.lines[0].productId, warehouseId: a.warehouse.id, quantity: 1 } });
    await expect(prisma.inventoryStock.create({ data: { companyId: a.company.id, productId: po.lines[0].productId, warehouseId: a.warehouse.id, quantity: 1 } })).rejects.toThrow();
    expect(new Decimal((await stock(po))[0].quantity).toString()).toBe('1');
  });
});
