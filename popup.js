// popup.js — runs when the user clicks the extension icon
// Asks background.js for the analysis and renders the UI

async function getCurrentHostname() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const url = new URL(tabs[0].url)
      resolve(url.hostname)
    })
  })
}

function renderError(message) {
  document.getElementById('content').innerHTML = `
    <div class="error">⚠️ ${message}</div>
  `
}

function renderResults(data) {
  document.getElementById('hostname').textContent = data.hostname

  const allowed = data.crawlers.filter(c => c.status === 'allowed').length
  const blocked = data.crawlers.filter(c => c.status === 'blocked').length
  const partial = data.crawlers.filter(c => c.status === 'partial').length

  const html = `
    <div class="summary">
      <div class="stat">
        <span class="stat-number allowed-count">${allowed}</span>
        <span class="stat-label">Allowed</span>
      </div>
      <div class="stat">
        <span class="stat-number blocked-count">${blocked}</span>
        <span class="stat-label">Blocked</span>
      </div>
      <div class="stat">
        <span class="stat-number partial-count">${partial}</span>
        <span class="stat-label">Partial</span>
      </div>
    </div>

    <div class="crawler-list">
      ${data.crawlers.map(crawler => `
        <div class="crawler-item">
          <div class="crawler-left">
            <span class="crawler-emoji">${crawler.emoji}</span>
            <div>
              <div class="crawler-name">${crawler.agent}</div>
              <div class="crawler-company">${crawler.company}</div>
            </div>
          </div>
          <span class="badge badge-${crawler.status}">
            ${crawler.status}
          </span>
        </div>
      `).join('')}
    </div>

    <div class="footer">
      Based on ${data.hostname}/robots.txt · ${new Date(data.fetchedAt).toLocaleTimeString()}
    </div>
  `

  document.getElementById('content').innerHTML = html
}

// ── Main ───────────────────────────────────────────────────────────────────
async function main() {
  const hostname = await getCurrentHostname()
  document.getElementById('hostname').textContent = hostname

  chrome.runtime.sendMessage(
    { type: 'GET_ANALYSIS', hostname },
    (response) => {
      if (!response || response.error) {
        renderError(response?.error || 'Something went wrong')
        return
      }
      renderResults(response)
    }
  )
}

main()