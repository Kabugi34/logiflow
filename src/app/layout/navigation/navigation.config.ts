export interface NavigationItem {
  label: string;
  route: string;
  icon: string;
  exact?: boolean;
  children?: NavigationItem[];
}

export interface WorkspaceConfig {
  name: string;
  homeRoute: string;
  searchPlaceholder: string;
  navigation: NavigationItem[];
}

export const manufacturerNavigation: NavigationItem[] = [
  {
    label: 'Dashboard',
    route: '/manufacturer/dashboard',
    icon: 'grid',
  },
  {
    label: 'Products',
    route: '/manufacturer/products',
    icon: 'package',
  },
  {
    label: 'Inventory',
    route: '/manufacturer/inventory',
    icon: 'layers',
  },
  {
    label: 'Purchase Orders',
    route: '/manufacturer/purchase-orders',
    icon: 'file-text',
  },
  {
    label: 'Payment history',
    route: '/manufacturer/payments',
    icon: 'credit-card',
  },
  { label: 'Supplier payout accounts', route: '/manufacturer/finance/beneficiaries', icon: 'credit-card' },
  {
    label: 'Shipments',
    route: '/manufacturer/shipments',
    icon: 'truck',
  },
  {
    label: 'Logistics',
    route: '/manufacturer/logistics',
    icon: 'map',
    children: [
      {
        label: 'Active Trips',
        route: '/manufacturer/logistics/trips',
        icon: 'route',
      },
      {
        label: 'Live Map',
        route: '/manufacturer/logistics/live-map',
        icon: 'map-pin',
      },
    ],
  },
  {
    label: 'Drivers',
    route: '/manufacturer/drivers',
    icon: 'steering-wheel',
  },
  {
    label: 'Vehicles',
    route: '/manufacturer/vehicles',
    icon: 'truck',
  },
  {
    label: 'Staff',
    route: '/manufacturer/staff',
    icon: 'id-card',
  },
  {
    label: 'Warehouses',
    route: '/manufacturer/warehouses',
    icon: 'warehouse',
  },
  {
    label: 'Reports',
    route: '/manufacturer/reports',
    icon: 'bar-chart',
  },
  {
    label: 'Settings',
    route: '/manufacturer/settings',
    icon: 'settings',
  },
];

export const distributorNavigation: NavigationItem[] = [
  {
    label: 'Dashboard',
    route: '/distributor/dashboard',
    icon: 'grid',
  },
  {
    label: 'Catalog',
    route: '/distributor/catalog',
    icon: 'package',
    exact: true,
  },
  {
    label: 'My Catalogue',
    route: '/distributor/catalog/my',
    icon: 'layers',
  },
  {
    label: 'Inventory',
    route: '/distributor/inventory',
    icon: 'layers',
  },
  {
    label: 'Purchases',
    route: '/distributor/procurement',
    icon: 'file-text',
  },
  {
    label: 'Payment history',
    route: '/distributor/payments',
    icon: 'credit-card',
  },
  { label: 'Supplier payout accounts', route: '/distributor/finance/beneficiaries', icon: 'credit-card' },
  {
    label: 'Logistics',
    route: '/distributor/logistics',
    icon: 'map',
  },
  {
    label: 'Drivers',
    route: '/distributor/drivers',
    icon: 'steering-wheel',
  },
  {
    label: 'Vehicles',
    route: '/distributor/vehicles',
    icon: 'truck',
  },
  {
    label: 'Staff',
    route: '/distributor/staff',
    icon: 'id-card',
  },
  {
    label: 'Warehouses',
    route: '/distributor/warehouses',
    icon: 'warehouse',
  },
  {
    label: 'Customers',
    route: '/distributor/customers',
    icon: 'contact',
  },
  {
    label: 'Orders',
    route: '/distributor/orders',
    icon: 'shopping-bag',
  },
];

export const manufacturerWorkspace: WorkspaceConfig = {
  name: 'Manufacturer',
  homeRoute: '/manufacturer/dashboard',
  searchPlaceholder: 'Universal lookup (PO, SKU, Driver)...',
  navigation: manufacturerNavigation,
};

export const distributorWorkspace: WorkspaceConfig = {
  name: 'Distributor',
  homeRoute: '/distributor/dashboard',
  searchPlaceholder: 'Search order, customer, SKU...',
  navigation: distributorNavigation,
};
