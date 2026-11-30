// Set this to a Mapbox public (pk.) access token for workspace maps.
window.__LOGIFLOW_CONFIG__ = {
  mapboxAccessToken: '',
  darajaPaymentsEnabled: true,
  paystackCardPaymentsEnabled: false,
  paystackMobileMoneyEnabled: false,
  ...(window.__LOGIFLOW_CONFIG__ || {}),
};
