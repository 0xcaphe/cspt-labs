// Level flags. The server reveals them on success; guides validate submissions against them.
export const FLAGS = {
  ledger1: 'LAB{ledger-payee-spoof}',
  ledger2: 'LAB{ledger-planted-html-xss}',
  ledger3: 'LAB{ledger-xss-payout-takeover}',
  ledger4: 'LAB{ledger-cspt2csrf-recovery}',
  ledger5: 'LAB{ledger-redirect-hop-xss}',
  ledger6: 'LAB{ledger-encoded-slash-xss}',
  ledger7: 'LAB{ledger-edge-double-decode}',
  ledger8: 'LAB{ledger-cookie-source-ato}',
  ledger9: 'LAB{ledger-second-order-csrf}',
  hard1: 'LAB{cspt-encoded-slash-check}',
  hard2: 'LAB{cspt-jsonp-script-gadget}',
  hard3: 'LAB{cspt-legacy-endpoint-ato}',
  hard4: 'LAB{cspt-coop-opener}',
};
