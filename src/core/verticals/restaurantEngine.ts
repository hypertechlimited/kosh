import { adToBs, resolveActiveDateAd } from '../bikramSambat';
import { fromPaisa, roundNpr, toPaisa } from '../money';
import type {
  KoshLedgerState,
  RestaurantOrder,
  RestaurantOrderChannel,
  RestaurantOrderItem,
  RestaurantOrderStatus,
} from '../types';
import { commitVerticalOps, getVerticalOps, nextVerticalSeq } from './storeHelpers';

export interface CreateRestaurantOrderInput {
  dateAd?: string;
  channel: RestaurantOrderChannel;
  tableLabel: string;
  customerName?: string;
  applyServiceCharge?: boolean;
  applyVat?: boolean;
  items: Array<{
    name: string;
    category?: string;
    qty: number;
    unitPrice: number;
    note?: string;
    batchNo?: string;
  }>;
  actor?: string;
  timestampIso?: string;
}

export interface RestaurantSummary {
  totalOrders: number;
  openOrders: number;
  preparingOrders: number;
  readyOrders: number;
  billedOrders: number;
  totalRevenue: number;
  avgTicketValue: number;
}

const VALID_TRANSITIONS: Record<RestaurantOrderStatus, readonly RestaurantOrderStatus[]> = {
  OPEN: ['PREPARING', 'READY', 'BILLED', 'CANCELLED'],
  PREPARING: ['READY', 'SERVED', 'BILLED', 'CANCELLED'],
  READY: ['SERVED', 'BILLED', 'CANCELLED'],
  SERVED: ['BILLED', 'CANCELLED'],
  BILLED: [],
  CANCELLED: [],
};

export function createRestaurantOrder(
  state: KoshLedgerState,
  input: CreateRestaurantOrderInput
): { state: KoshLedgerState; order: RestaurantOrder } {
  if (!input.items || input.items.length === 0) {
    throw new Error('Add at least one menu item to create an order.');
  }

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const store = getVerticalOps(state);
  const seqRes = nextVerticalSeq(store.nextSeq, 'RESTAURANT_ORDER');
  const orderNo = `ORD-${String(seqRes.seq).padStart(4, '0')}`;
  const kotNo = `KOT-${String(seqRes.seq).padStart(3, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  let subtotalPaisa = 0;
  const items: RestaurantOrderItem[] = input.items.map((item, idx) => {
    const qty = roundNpr(Math.max(0, item.qty));
    const unitPrice = roundNpr(Math.max(0, item.unitPrice));
    if (!item.name.trim() || qty <= 0) {
      throw new Error(`Order item ${idx + 1}: name and positive quantity are required.`);
    }
    const linePaisa = Math.round(toPaisa(qty) * unitPrice);
    subtotalPaisa += linePaisa;
    return {
      id: `roi_${seqRes.seq}_${idx + 1}`,
      name: item.name.trim(),
      category: item.category?.trim() || 'Kitchen',
      qty,
      unitPrice,
      lineTotal: fromPaisa(linePaisa),
      ...(item.note?.trim() ? { note: item.note.trim() } : {}),
      ...(item.batchNo?.trim() ? { batchNo: item.batchNo.trim().toUpperCase() } : {}),
    };
  });

  const serviceChargePaisa = input.applyServiceCharge ? Math.round(subtotalPaisa * 0.1) : 0;
  const taxablePaisa = subtotalPaisa + serviceChargePaisa;
  const vatEnabled = input.applyVat !== false && state.company.isVatRegistered !== false;
  const vatPaisa = vatEnabled ? Math.round(taxablePaisa * 0.13) : 0;
  const totalPaisa = taxablePaisa + vatPaisa;

  const order: RestaurantOrder = {
    id: `ord_${seqRes.seq}_${dateAd.replace(/-/g, '')}`,
    orderNo,
    kotNo,
    dateAd,
    dateBs,
    channel: input.channel,
    tableLabel: input.tableLabel.trim() || (input.channel === 'TAKEAWAY' ? 'Counter' : 'Table 1'),
    ...(input.customerName?.trim() ? { customerName: input.customerName.trim() } : {}),
    status: 'OPEN',
    items,
    subtotal: fromPaisa(subtotalPaisa),
    serviceCharge: fromPaisa(serviceChargePaisa),
    vatAmount: fromPaisa(vatPaisa),
    totalAmount: fromPaisa(totalPaisa),
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  return {
    order,
    state: commitVerticalOps(
      state,
      { ...store, restaurantOrders: [order, ...store.restaurantOrders], nextSeq: seqRes.updated },
      {
        entityRef: orderNo,
        summary: `Created order ${orderNo} / ${kotNo} (${order.tableLabel} · NPR ${order.totalAmount.toFixed(2)})`,
        payload: { orderNo, kotNo, channel: order.channel, tableLabel: order.tableLabel, totalAmount: order.totalAmount },
        dateAd,
        actor: input.actor,
        timestampIso: nowIso,
      }
    ),
  };
}

export function advanceRestaurantOrderStatus(
  state: KoshLedgerState,
  input: {
    orderId: string;
    nextStatus: RestaurantOrderStatus;
    paymentMode?: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT';
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; order: RestaurantOrder } {
  const store = getVerticalOps(state);
  const target = store.restaurantOrders.find((o) => o.id === input.orderId);
  if (!target) throw new Error('Restaurant order not found.');
  if (!VALID_TRANSITIONS[target.status].includes(input.nextStatus)) {
    throw new Error(`Cannot transition order ${target.orderNo} from ${target.status} to ${input.nextStatus}.`);
  }

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const updated: RestaurantOrder = {
    ...target,
    status: input.nextStatus,
    ...(input.paymentMode ? { paymentMode: input.paymentMode } : {}),
    updatedAtIso: nowIso,
  };

  return {
    order: updated,
    state: commitVerticalOps(
      state,
      { ...store, restaurantOrders: store.restaurantOrders.map((o) => (o.id === target.id ? updated : o)) },
      {
        entityRef: target.orderNo,
        summary: `Order ${target.orderNo} (${target.kotNo}) → ${input.nextStatus}`,
        payload: { orderNo: target.orderNo, from: target.status, to: input.nextStatus, paymentMode: input.paymentMode },
        actor: input.actor,
        timestampIso: nowIso,
      }
    ),
  };
}

export function summarizeRestaurantOrders(orders: readonly RestaurantOrder[]): RestaurantSummary {
  let openOrders = 0;
  let preparingOrders = 0;
  let readyOrders = 0;
  let billedOrders = 0;
  let totalRevPaisa = 0;

  for (const o of orders) {
    if (o.status === 'OPEN') openOrders += 1;
    else if (o.status === 'PREPARING') preparingOrders += 1;
    else if (o.status === 'READY' || o.status === 'SERVED') readyOrders += 1;
    else if (o.status === 'BILLED') {
      billedOrders += 1;
      totalRevPaisa += toPaisa(o.totalAmount);
    }
  }

  return {
    totalOrders: orders.length,
    openOrders,
    preparingOrders,
    readyOrders,
    billedOrders,
    totalRevenue: fromPaisa(totalRevPaisa),
    avgTicketValue: billedOrders > 0 ? fromPaisa(Math.round(totalRevPaisa / billedOrders)) : 0,
  };
}
