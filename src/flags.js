// Level flags. The server reveals them on success; guides validate submissions against them.
export const FLAGS = {
  level1: 'LAB{cspt-internal-api-read}',
  level2: 'LAB{cspt-to-dom-xss}',
  level3: 'LAB{cspt-encoded-dots-bypass}',
  level4: 'LAB{cspt-xss-to-account-takeover}',
  cookies: 'LAB{cookie-session-fixation}',
  proxy: 'LAB{cspt-proxy-double-decode}',
  hard1: 'LAB{cspt-encoded-slash-check}',
  hard2: 'LAB{cspt-jsonp-script-gadget}',
  hard3: 'LAB{cspt-legacy-endpoint-ato}',
  coop: 'LAB{cspt-coop-opener}',
  redirect: 'LAB{cspt-open-redirect-xss}',
};
