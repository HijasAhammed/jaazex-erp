'use strict';
// Called only by guarded prepare after new-database identity + migrations are verified.
const { randomBytes, randomUUID } = require('node:crypto');
async function initialize() {
  const { prisma } = require('../src/config/database.ts');
  const { SeedService } = require('../src/services/seed.service.ts');
  const { PasswordService } = require('../src/services/password.service.ts');
  const { UserPermissionGrantService } = require('../src/services/user-permission-grant.service.ts');
  const { GoodsReceiptService } = require('../src/services/goods-receipt.service.ts');
  const [identity] = await prisma.$queryRaw`SELECT current_database() database`;
  const selected = new URL(process.env.TEST_DATABASE_URL).pathname.slice(1);
  if (!/^jaazex_erp_test_[0-9]{13}_[a-f0-9]{8}$/.test(selected) || identity.database !== selected
    || process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL) throw Error('Fixture identity rejected');
  // Empty database is mandatory; fixtures are never resumed or appended to prior attempts.
  if (await prisma.company.count() || await prisma.user.count()) throw Error('Fixture database not empty');
  await SeedService.seedAll();
  const platform = await prisma.company.create({ data: { companyCode: 'BROWSER-PLATFORM', name: 'Synthetic fixture platform', country: 'INDIA', currency: 'INR' } });
  const superRole = await prisma.role.findUniqueOrThrow({ where: { name: 'SUPER_ADMIN' } });
  const actor = await prisma.user.create({ data: { companyId: platform.id, roleId: superRole.id, email: randomUUID() + '@example.test',
    fullName: 'Synthetic grant auditor', passwordHash: await PasswordService.hash(randomBytes(32).toString('base64url')), status: 'ACTIVE' } });
  const permissions = ['supplier_invoices.read', 'supplier_invoices.create', 'supplier_invoices.finalize', 'supplier_payments.read', 'supplier_payments.create'];
  const publicFixtures = [], logins = [];
  for (const country of ['INDIA', 'UAE', 'INDIA']) {
    const index = publicFixtures.length, restricted = index === 2, currency = country === 'INDIA' ? 'INR' : 'AED';
    const company = await prisma.company.create({ data: { companyCode: 'BROWSER-' + index, name: 'Synthetic browser ' + index,
      country, currency, state: country === 'INDIA' ? 'Kerala' : 'Dubai' } });
    const role = await prisma.role.findUniqueOrThrow({ where: { name: restricted ? 'EMPLOYEE' : 'COMPANY_ADMIN' } });
    const password = randomBytes(32).toString('base64url');
    const user = await prisma.user.create({ data: { companyId: company.id, roleId: role.id, email: 'browser-' + index + '@example.test',
      fullName: 'Synthetic browser operator ' + index, passwordHash: await PasswordService.hash(password), status: 'ACTIVE' } });
    const plan = await prisma.plan.findUniqueOrThrow({ where: { code: 'ENTERPRISE' } });
    await prisma.companySubscription.create({ data: { companyId: company.id, planId: plan.id, status: 'ACTIVE' } });
    await prisma.companyTaxConfig.create({ data: { companyId: company.id, taxRegime: country === 'INDIA' ? 'GST' : 'VAT',
      state: country === 'INDIA' ? 'Kerala' : 'Dubai', gstin: country === 'INDIA' ? '32ABCDE1234F1Z5' : null,
      trn: country === 'UAE' ? '100123456789003' : null, isRegistered: true, taxRegistrationType: 'REGULAR', taxRegistrationStatus: 'ACTIVE' } });
    // Structure-only tax identifiers, deliberately confined to the fresh synthetic database.
    if (!restricted) await UserPermissionGrantService.provision({ companyId: company.id, userId: user.id, permissions,
      reason: 'Approved disposable browser acceptance fixtures only' }, { authorized: true, actorUserId: actor.id });
    const supplier = await prisma.supplier.create({ data: { companyId: company.id, supplierCode: 'BROWSER-SUP', name: 'Synthetic browser supplier',
      country, currency, state: country === 'INDIA' ? 'Kerala' : 'Dubai', taxRegistrationType: 'REGULAR',
      taxRegistrationNumber: country === 'INDIA' ? '32ABCDE1234F1Z5' : '100123456789003' } });
    const category = await prisma.productCategory.create({ data: { companyId: company.id, code: 'BROWSER', name: 'Synthetic goods' } });
    const unit = await prisma.unitOfMeasure.create({ data: { companyId: company.id, code: 'PCS', name: 'Pieces', symbol: 'pcs' } });
    const warehouse = await prisma.warehouse.create({ data: { companyId: company.id, warehouseCode: 'BROWSER-WH', name: 'Synthetic warehouse', country } });
    const product = await prisma.product.create({ data: { companyId: company.id, sku: 'BROWSER-SKU', name: 'Synthetic goods', categoryId: category.id,
      unitId: unit.id, currency, productType: 'GOODS', isStockTracked: true, taxCategory: country === 'INDIA' ? 'GST_STANDARD' : 'VAT_STANDARD', defaultTaxRate: country === 'INDIA' ? 18 : 5 } });
    const po = await prisma.purchaseOrder.create({ data: { companyId: company.id, poNumber: 'BROWSER-PO-' + index, supplierId: supplier.id,
      currency, status: 'CONFIRMED', subtotal: '100.00', totalAmount: '100.00', createdByUserId: user.id,
      lines: { create: { productId: product.id, quantity: '1.0000', unitPrice: '100.00', lineTotal: '100.00' } } }, include: { lines: true } });
    const receipt = await GoodsReceiptService.create(company.id, user.id, po.id, { requestId: randomUUID(), warehouseId: warehouse.id,
      lines: [{ purchaseOrderLineId: po.lines[0].id, productId: product.id, quantity: '1.0000', unitCost: '100.0000' }] });
    publicFixtures.push({ companyId: company.id, userId: user.id, country, currency, restricted, supplierId: supplier.id, productId: product.id,
      poId: po.id, grnId: receipt.receipt.id, expectedTotal: country === 'INDIA' ? '118.00' : '105.00' });
    logins.push({ companyId: company.id, email: user.email, password, restricted });
  }
  // No supplier invoices, payments or authentication sessions are created during preparation.
  return { publicFixtures, logins };
}
async function disconnect() { await require('../src/config/database.ts').prisma.$disconnect(); }
module.exports = { initialize, disconnect };
