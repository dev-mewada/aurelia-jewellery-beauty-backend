const brand = {
  name: (process.env.BRAND_NAME || '').trim() || 'AURELIA & CO.',
  tagline: (process.env.BRAND_TAGLINE || '').trim() || 'Sculpted Light. Ritual Beauty.',
  supportEmail: (process.env.SUPPORT_EMAIL || '').trim() || 'concierge@aurelia-atelier.example',
  currency: 'INR',
  currencySymbol: '₹',
  palette: {
    cream: '#F5EFE6',
    gold: '#C6A46A',
    charcoal: '#202020',
    white: '#FFFFFF',
    rose: '#D9B8B0',
    brown: '#49372F',
  },
};

module.exports = brand;
