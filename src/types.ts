export interface Product {
  id: string;
  title: string;
  titleEn?: string;
  category: string;
  price: number;
  originalPrice?: number;
  sellerPhone: string;
  whatsappNumber: string;
  description: string;
  descriptionEn?: string;
  image: string;
  images?: string[];
  features?: string[];
  stockStatus: 'in_stock' | 'limited' | 'preorder';
  badge?: string;
  unit?: string;
  rating?: number;
  reviewCount?: number;
  soldCount?: string; // e.g. "8.7K+ sold"
  stockLeft?: number; // e.g. 11
  lightningDeal?: boolean;
  sellerId?: string;
  sellerName?: string;
  sellerRole?: 'admin' | 'agent';
  approvalStatus?: 'approved' | 'pending' | 'rejected';
  updatedAt?: string;
  colors?: string[];
  sizes?: string[];
  quality?: string; // মান
  whatsIncluded?: string; // কি কি আছে
  benefits?: string; // কেমন সুবিধা
  featuresEn?: string[];
  qualityEn?: string;
  whatsIncludedEn?: string;
  benefitsEn?: string;
  viewCount?: number; // real product-detail views (admin market section)
}

export interface OrderLocation {
  lat: number;
  lng: number;
  address?: string;
  mapUrl?: string;
  accuracy?: number;
}

export interface OrderItem {
  productId: string;
  productTitle: string;
  unitPrice: number;
  quantity: number;
  variantSummary?: string;
  sellerId?: string;
  sellerName?: string;
  commissionPercent?: number;
  adminAmount?: number;
  agentAmount?: number;
}

export interface PaymentSplit {
  ownerId: string; // 'admin' or agent user id
  ownerName: string;
  subtotal: number;
  commissionPercent: number;
  adminAmount: number;
  agentAmount: number;
  bkashNumber?: string;
  nagadNumber?: string;
  shopBkashNumber?: string;
  shopNagadNumber?: string;
}

export interface SellerPaymentInfo {
  id: string;
  name: string;
  shopName?: string;
  bkashNumber?: string;
  nagadNumber?: string;
  commissionPercent: number;
}

export interface AgentPermissions {
  addEditProducts: boolean;
  deleteProducts: boolean;
  changePrice: boolean;
  viewOrders: boolean;
  manageOrders: boolean;
  viewCustomerInfo: boolean;
}

export const DEFAULT_AGENT_PERMISSIONS: AgentPermissions = {
  addEditProducts: true,
  deleteProducts: false,
  changePrice: true,
  viewOrders: true,
  manageOrders: false,
  viewCustomerInfo: false
};

export interface Order {
  id: string;
  productId: string;
  productTitle: string;
  productPrice: number;
  quantity: number;
  items?: OrderItem[];
  deliveryCharge: number;
  totalAmount: number;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  district: string;
  notes?: string;
  paymentMethod: 'cod' | 'bkash' | 'nagad';
  paymentTrxId?: string;
  paymentSenderPhone?: string;
  status: 'pending' | 'confirmed' | 'delivered' | 'cancelled';
  cancelReason?: string;
  trackingStep?: 1 | 2 | 3 | 4; // 1: Placed, 2: Packed, 3: On The Way, 4: Delivered
  location?: OrderLocation;
  createdAt: string;
  customerId?: string;
  sellerId?: string;
  creditUsed?: number;
  walletKey?: string;
  variantSummary?: string;
  couponCode?: string;
  couponDiscount?: number;
  paymentSplits?: PaymentSplit[];
  confirmedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
}

export interface WalletTransaction {
  id: string;
  type: 'credit' | 'debit';
  amount: number;
  reason: string;
  promoId?: string;
  orderId?: string;
  createdAt: string;
}

export interface WalletAccount {
  walletKey: string;
  balance: number;
  claimedPromos: string[];
  transactions: WalletTransaction[];
  updatedAt: string;
}

export interface RefundClaim {
  id: string;
  orderId: string;
  customerName: string;
  customerPhone: string;
  walletKey: string;
  issueType: 'damaged' | 'wrong_item' | 'not_delivered' | 'quality_issue' | 'other';
  description: string;
  requestedAmount: number;
  productPrice?: number;
  deductionAmount?: number; // 30% deduction
  refundAmount?: number; // 70% customer receives
  status: 'pending' | 'approved' | 'rejected' | 'resolved';
  adminNote?: string;
  refundCreditAmount?: number;
  createdAt: string;
  decidedAt?: string;
}

export interface SupportAgentConfig {
  enabled: boolean;
  agentName: string;
  greetingBn: string;
  greetingEn: string;
  customInstructions: string;
  supportPhone: string;
  supportWhatsapp: string;
  bkashNumber?: string;
  nagadNumber?: string;
  publicSiteUrl?: string;
  updatedAt: string;
}

export interface SupportChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface Review {
  id: string;
  productId: string;
  userName: string;
  userPhone?: string;
  userIdentifier?: string;
  rating: number; // 1 to 5
  comment: string;
  createdAt: string;
  verifiedPurchase?: boolean;
  likes?: number;
}

export type UserRole = 'admin' | 'agent' | 'customer';

export interface User {
  id: string;
  name: string;
  identifier: string; // Email or Phone
  type: 'email' | 'phone';
  role: UserRole;
  shopName?: string;
  isApprovedAgent?: boolean;
  bkashNumber?: string;
  nagadNumber?: string;
  commissionPercent?: number;
  permissions?: AgentPermissions;
  isDisabled?: boolean;
  avatar?: string;
  address?: string;
  district?: string;
  alternatePhone?: string;
  email?: string;
  phone?: string;
  totpEnabled?: boolean;
  personalisedRecommendations?: boolean;
  referralCode?: string;
  referredByUserId?: string;
  referralDisabled?: boolean;
  notes?: string;
  createdAt: string;
}

export interface AgentApplication {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  userEmail?: string;
  shopName: string;
  shopCategory: string;
  address: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedVariant?: {
    color: string;
    model: string;
  };
}

export type ViewMode = 'showcase' | 'grid';
export type AppTheme = 'light' | 'dark';

export interface AuditEvent {
  id: string;
  at: string;
  type: string;
  actor: string;
  orderId?: string;
  customerPhone?: string;
  summary: string;
}
