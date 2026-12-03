import { API_CONFIG } from './api.config';

/** Central route registry. Keep HTTP behavior and response mapping in services. */
export const API_ENDPOINTS = {
  payments: {
    transactions: `${API_CONFIG.baseUrl}/payments`,
    initiate: `${API_CONFIG.baseUrl}/payments/initiate`,
    ledgerBalance: `${API_CONFIG.baseUrl}/organization/ledger-balance`,
    byId: (id: string) => `${API_CONFIG.baseUrl}/payments/${encodeURIComponent(id)}`,
    orderPayments: (id: string) => `${API_CONFIG.baseUrl}/orders/${encodeURIComponent(id)}/payments`,
  },
  finance: {
    banks: `${API_CONFIG.baseUrl}/finance/beneficiaries/banks`,
    mobileMoneyProviders: `${API_CONFIG.baseUrl}/finance/beneficiaries/mobile-money-providers`,
    resolveBankAccount: `${API_CONFIG.baseUrl}/finance/beneficiaries/resolve-bank-account`,
    beneficiaries: `${API_CONFIG.baseUrl}/finance/beneficiaries`,
    ledgerBalance: `${API_CONFIG.baseUrl}/organization/ledger-balance`,
  },
  auth: {
    accessRequest: `${API_CONFIG.apiRoot}/access-requests`,
    activate: `${API_CONFIG.apiRoot}/access-requests/activate`,
    activationResend: `${API_CONFIG.apiRoot}/auth/resend-verification`,
    verifyAccount: `${API_CONFIG.apiRoot}/auth/verify-account`,
    login: `${API_CONFIG.apiRoot}/auth/login`,
    refresh: `${API_CONFIG.apiRoot}/auth/refresh`,
    logout: `${API_CONFIG.apiRoot}/auth/logout`,
    me: `${API_CONFIG.apiRoot}/users/me`,
    passwordResetRequest: `${API_CONFIG.apiRoot}/auth/forgot-password`,
    passwordReset: `${API_CONFIG.apiRoot}/auth/reset-password`,
  },
  users: {
    me: `${API_CONFIG.apiRoot}/users/me`,
    meAvatar: `${API_CONFIG.apiRoot}/users/me/avatar`,
  },
  manufacturer: {
    purchaseOrderFinancialStatus: (id: string) =>
      `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}/financial-status`,
    drivers: `${API_CONFIG.baseUrl}/drivers`,
    driverInvitations: `${API_CONFIG.baseUrl}/drivers/invitations`,
    driver: (id: string) => `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}`,
    driverInvitationResend: (id: string) =>
      `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}/invitation/resend`,
    driverInvitation: (id: string) =>
      `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}/invitation`,
    driverStatus: (id: string) => `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}/status`,
    driverOperationalStatus: (id: string) =>
      `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}/operational-status`,
    driverApplicationDecision: (id: string) =>
      `${API_CONFIG.baseUrl}/driver-applications/${encodeURIComponent(id)}/decision`,
    vehicles: `${API_CONFIG.baseUrl}/vehicles`,
    vehicle: (id: string) => `${API_CONFIG.baseUrl}/vehicles/${encodeURIComponent(id)}`,
    vehicleStatus: (id: string) =>
      `${API_CONFIG.baseUrl}/vehicles/${encodeURIComponent(id)}/status`,
    members: `${API_CONFIG.baseUrl}/members`,
    memberInvitations: `${API_CONFIG.baseUrl}/members/invitations`,
    member: (id: string) => `${API_CONFIG.baseUrl}/members/${encodeURIComponent(id)}`,
    memberStatus: (id: string) => `${API_CONFIG.baseUrl}/members/${encodeURIComponent(id)}/status`,
    products: `${API_CONFIG.baseUrl}/products`,
    product: (id: string) => `${API_CONFIG.baseUrl}/products/${encodeURIComponent(id)}`,
    productPublication: (id: string) =>
      `${API_CONFIG.baseUrl}/products/${encodeURIComponent(id)}/publication`,
    productAuthorizations: `${API_CONFIG.baseUrl}/products/authorizations`,
    incomingProductAuthorizations: `${API_CONFIG.baseUrl}/products/authorizations/incoming`,
    productAuthorizationDecision: (id: string) =>
      `${API_CONFIG.baseUrl}/products/authorizations/${encodeURIComponent(id)}/decision`,
    stockItems: `${API_CONFIG.apiRoot}/stock/items`,
    stockItem: (id: string) => `${API_CONFIG.apiRoot}/stock/items/${encodeURIComponent(id)}`,
    stockItemWarehouse: (id: string, warehouseId: string) =>
      `${API_CONFIG.apiRoot}/stock/items/${encodeURIComponent(id)}/warehouse/${encodeURIComponent(warehouseId)}`,
    stockItemIntakes: (id: string) => `${API_CONFIG.apiRoot}/stock/items/${encodeURIComponent(id)}/intakes`,
    stockItemMovements: (id: string) => `${API_CONFIG.apiRoot}/stock/items/${encodeURIComponent(id)}/movements`,
    warehouses: `${API_CONFIG.baseUrl}/warehouses`,
    warehouse: (id: string) => `${API_CONFIG.baseUrl}/warehouses/${encodeURIComponent(id)}`,
    purchaseOrders: `${API_CONFIG.baseUrl}/manufacturer/purchase-orders`,
    purchaseOrderConfirmPayment: (id: string) =>
      `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}/settlement/confirm`,
    purchaseOrderCancelOverdue: (id: string) =>
      `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}/cancel-overdue`,
    purchaseOrderProof: (id: string, documentId: string) =>
      `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}/settlement/proofs/${encodeURIComponent(documentId)}`,
    purchaseOrderDecision: (id: string) =>
      `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}/decision`,
    purchaseOrder: (id: string) => `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}`,
    purchaseOrderFulfilmentRetry: (id: string) => `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}/fulfilment/retry`,
    purchaseOrderPick: (id: string) => `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}/warehouse/pick`,
    purchaseOrderPack: (id: string) => `${API_CONFIG.baseUrl}/manufacturer/purchase-orders/${encodeURIComponent(id)}/warehouse/pack`,
    shipments: `${API_CONFIG.baseUrl}/manufacturer/shipments`,
    shipment: (id: string) => `${API_CONFIG.baseUrl}/manufacturer/shipments/${encodeURIComponent(id)}`,
    shipmentStatus: (id: string) =>
      `${API_CONFIG.baseUrl}/manufacturer/shipments/${encodeURIComponent(id)}/status`,
    organization: `${API_CONFIG.baseUrl}/organization`,
    organizationNotificationPreferences: `${API_CONFIG.baseUrl}/organization/notification-preferences`,
    stockAudits: `${API_CONFIG.apiRoot}/stock/audits`,
    tripDriverPing: (id: string) =>
      `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/driver-ping`,
    tripRerouteProposals: (id: string) =>
      `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/reroute-proposals`,
    trips: `${API_CONFIG.baseUrl}/trips`,
    tripTracking: (id: string) => `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/tracking`,
    tripAssignment: (id: string) => `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/assign`,
    tripDispatch: (id: string) => `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/dispatch`,
    tripStatus: (id: string) => `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/status`,
  },
  distributor: {
    resellerListings: `${API_CONFIG.baseUrl}/distributor/reseller-listings`,
    eligibleResellerProducts: `${API_CONFIG.baseUrl}/distributor/reseller-listings/eligible-products`,
    resellerListing: (id: string) => `${API_CONFIG.baseUrl}/distributor/reseller-listings/${encodeURIComponent(id)}`,
    resellerListingPrice: (id: string) => `${API_CONFIG.baseUrl}/distributor/reseller-listings/${encodeURIComponent(id)}/price`,
    resellerListingPause: (id: string) => `${API_CONFIG.baseUrl}/distributor/reseller-listings/${encodeURIComponent(id)}/pause`,
    resellerListingResume: (id: string) => `${API_CONFIG.baseUrl}/distributor/reseller-listings/${encodeURIComponent(id)}/resume`,
    checkouts: `${API_CONFIG.baseUrl}/checkouts`,
    checkout: (id: string) => `${API_CONFIG.baseUrl}/checkouts/${encodeURIComponent(id)}`,
    checkoutOrders: (id: string) => `${API_CONFIG.baseUrl}/checkouts/${encodeURIComponent(id)}/orders`,
    checkoutPayment: (id: string) => `${API_CONFIG.baseUrl}/checkouts/${encodeURIComponent(id)}/payment`,
    checkoutAllocations: (id: string) => `${API_CONFIG.baseUrl}/checkouts/${encodeURIComponent(id)}/allocations`,
    checkoutPaymentState: (id: string) => `${API_CONFIG.baseUrl}/checkouts/${encodeURIComponent(id)}/payment`,
    checkoutCancel: (id: string) => `${API_CONFIG.baseUrl}/checkouts/${encodeURIComponent(id)}/cancel`,
    products: `${API_CONFIG.baseUrl}/products`,
    productImage: (id: string) => `${API_CONFIG.baseUrl}/products/${encodeURIComponent(id)}/image`,
    productAuthorizations: `${API_CONFIG.baseUrl}/products/authorizations`,
    productAuthorizationRequest: (id: string) =>
      `${API_CONFIG.baseUrl}/products/${encodeURIComponent(id)}/authorization-requests`,
    purchaseOrders: `${API_CONFIG.baseUrl}/purchase-orders`,
    purchaseOrder: (id: string) =>
      `${API_CONFIG.baseUrl}/purchase-orders/${encodeURIComponent(id)}`,
    purchaseOrderSettlements: (id: string) =>
      `${API_CONFIG.baseUrl}/purchase-orders/${encodeURIComponent(id)}/settlements`,
    orders: `${API_CONFIG.baseUrl}/orders`,
    orderStatus: (id: string) => `${API_CONFIG.baseUrl}/orders/${encodeURIComponent(id)}/status`,
    paymentInitiate: `${API_CONFIG.baseUrl}/payments/initiate`,
    paymentStatus: (orderId: string) =>
      `${API_CONFIG.baseUrl}/payments/${encodeURIComponent(orderId)}/status`,
    stockItems: `${API_CONFIG.apiRoot}/stock/items`,
    stockItem: (id: string) => `${API_CONFIG.apiRoot}/stock/items/${encodeURIComponent(id)}`,
    stockItemMovements: (id: string) =>
      `${API_CONFIG.apiRoot}/stock/items/${encodeURIComponent(id)}/movements`,
    restockRequests: `${API_CONFIG.apiRoot}/stock/restock-request`,
    restockRequestStatus: (id: string) =>
      `${API_CONFIG.apiRoot}/stock/restock-request/${encodeURIComponent(id)}/status`,
    stockOffers: `${API_CONFIG.apiRoot}/stock/offers`,
    stockOffer: (id: string) => `${API_CONFIG.apiRoot}/stock/offers/${encodeURIComponent(id)}`,
    warehouses: `${API_CONFIG.baseUrl}/warehouses`,
    warehouse: (id: string) => `${API_CONFIG.baseUrl}/warehouses/${encodeURIComponent(id)}`,
    drivers: `${API_CONFIG.baseUrl}/drivers`,
    platformDrivers: `${API_CONFIG.baseUrl}/drivers/platform`,
    driverInvitations: `${API_CONFIG.baseUrl}/drivers/invitations`,
    driver: (id: string) => `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}`,
    driverInvitationResend: (id: string) =>
      `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}/invitation/resend`,
    driverInvitation: (id: string) =>
      `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}/invitation`,
    driverStatus: (id: string) => `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}/status`,
    driverOperationalStatus: (id: string) =>
      `${API_CONFIG.baseUrl}/drivers/${encodeURIComponent(id)}/operational-status`,
    driverApplicationDecision: (id: string) =>
      `${API_CONFIG.baseUrl}/driver-applications/${encodeURIComponent(id)}/decision`,
    vehicles: `${API_CONFIG.baseUrl}/vehicles`,
    vehicle: (id: string) => `${API_CONFIG.baseUrl}/vehicles/${encodeURIComponent(id)}`,
    vehicleStatus: (id: string) =>
      `${API_CONFIG.baseUrl}/vehicles/${encodeURIComponent(id)}/status`,
    members: `${API_CONFIG.baseUrl}/members`,
    memberInvitations: `${API_CONFIG.baseUrl}/members/invitations`,
    member: (id: string) => `${API_CONFIG.baseUrl}/members/${encodeURIComponent(id)}`,
    memberStatus: (id: string) => `${API_CONFIG.baseUrl}/members/${encodeURIComponent(id)}/status`,
    trips: `${API_CONFIG.baseUrl}/trips`,
    tripTracking: (id: string) => `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/tracking`,
    tripAssignment: (id: string) => `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/assign`,
    tripDispatch: (id: string) => `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/dispatch`,
    tripStatus: (id: string) => `${API_CONFIG.baseUrl}/trips/${encodeURIComponent(id)}/status`,
  },
  driverInvitation: {
    details: (token: string) =>
      `${API_CONFIG.apiRoot}/invitations/${encodeURIComponent(token)}`,
    accept: (token: string) =>
      `${API_CONFIG.apiRoot}/invitations/${encodeURIComponent(token)}/accept`,
  },
  warehouseOperations: {
    shipments: `${API_CONFIG.baseUrl}/purchase-order-shipments`,
    receiveShipment: (id: string) =>
      `${API_CONFIG.baseUrl}/purchase-order-shipments/${encodeURIComponent(id)}/receive`,
    confirmDeliveryCode: (id: string) =>
      `${API_CONFIG.baseUrl}/purchase-order-shipments/${encodeURIComponent(id)}/delivery-code`,
    stockItemLocations: (id: string) =>
      `${API_CONFIG.apiRoot}/stock/items/${encodeURIComponent(id)}/locations`,
    stockItemMovements: (id: string) =>
      `${API_CONFIG.apiRoot}/stock/items/${encodeURIComponent(id)}/movements`,
    orderPick: (id: string) =>
      `${API_CONFIG.baseUrl}/orders/${encodeURIComponent(id)}/warehouse/pick`,
    orderPickAll: (id: string) =>
      `${API_CONFIG.baseUrl}/orders/${encodeURIComponent(id)}/warehouse/pick-all`,
    orderPack: (id: string) =>
      `${API_CONFIG.baseUrl}/orders/${encodeURIComponent(id)}/warehouse/pack`,
  },
} as const;
