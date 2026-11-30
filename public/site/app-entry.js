(() => {
  if (location.pathname !== '/') return;
  const reset = location.hash.startsWith('#password-reset');
  const billing = new URLSearchParams(location.search).get('billing');
  if (reset || billing === 'success' || billing === 'cancel') {
    location.replace('/app' + location.search + location.hash);
  }
})();
