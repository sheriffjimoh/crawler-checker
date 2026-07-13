// content.js runs inside every webpage you visit
// Its only job here is to tell the background script
// what the current page's hostname is

// Send the current site's hostname to background.js
chrome.runtime.sendMessage({
  type: 'PAGE_VISITED',
  hostname: window.location.hostname,  // e.g. "medium.com"
  href: window.location.href           // e.g. "https://medium.com/blog/post"
})