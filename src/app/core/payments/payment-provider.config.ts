export interface EnabledPaymentProviders {
  daraja: boolean;
  paystackCard: boolean;
  paystackMobileMoney: boolean;
}

/** Public feature flags; provider credentials and secrets stay on the backend. */
export function enabledPaymentProviders(): EnabledPaymentProviders {
  const config = typeof window === 'undefined' ? undefined : window.__LOGIFLOW_CONFIG__;
  return {
    daraja: config?.darajaPaymentsEnabled !== false,
    paystackCard: config?.paystackCardPaymentsEnabled === true,
    paystackMobileMoney: config?.paystackMobileMoneyEnabled === true,
  };
}
