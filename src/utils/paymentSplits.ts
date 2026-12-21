import type { Product, SellerPaymentInfo } from '../types';

export interface PaymentGroup {
  ownerId: string;
  ownerName: string;
  subtotal: number;
  commissionPercent: number;
  adminAmount: number;
  agentAmount: number;
  bkashNumber?: string;
  nagadNumber?: string;
}

export function buildPaymentGroups(
  items: Array<{ product: Product; quantity: number }>,
  sellers: SellerPaymentInfo[],
  shopBkash?: string,
  shopNagad?: string
): PaymentGroup[] {
  const groups = new Map<string, PaymentGroup>();
  for (const { product, quantity } of items) {
    const seller = product.sellerId ? sellers.find((s) => s.id === product.sellerId) : undefined;
    const isAgent = Boolean(seller && product.sellerRole === 'agent');
    const ownerId = isAgent ? seller!.id : 'admin';
    const subtotal = Math.round(product.price * Math.max(1, quantity));
    const existing = groups.get(ownerId);
    if (existing) {
      existing.subtotal += subtotal;
    } else {
      groups.set(ownerId, {
        ownerId,
        ownerName: isAgent ? seller!.shopName || seller!.name : 'Market places (এডমিন)',
        subtotal,
        commissionPercent: isAgent ? Math.min(100, Math.max(0, seller!.commissionPercent || 0)) : 100,
        adminAmount: 0,
        agentAmount: 0,
        bkashNumber: isAgent ? seller!.bkashNumber : shopBkash,
        nagadNumber: isAgent ? seller!.nagadNumber : shopNagad
      });
    }
  }
  for (const g of groups.values()) {
    if (g.ownerId === 'admin') {
      g.adminAmount = g.subtotal;
      g.agentAmount = 0;
    } else {
      g.adminAmount = Math.round((g.subtotal * g.commissionPercent) / 100);
      g.agentAmount = g.subtotal - g.adminAmount;
    }
  }
  return Array.from(groups.values());
}
