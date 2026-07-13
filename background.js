// background.js — the engine of the extension
// Runs as a service worker silently in the background

// ── The AI crawlers we check for ──────────────────────────────────────────
// Each entry has the user-agent name as it appears in robots.txt
// and human-readable info about who owns it
const AI_CRAWLERS = [
  { agent: 'GPTBot',              company: 'OpenAI',      emoji: '🟢' },
  { agent: 'ChatGPT-User',        company: 'OpenAI',      emoji: '🟢' },
  { agent: 'ClaudeBot',           company: 'Anthropic',   emoji: '🟠' },
  { agent: 'Claude-Web',          company: 'Anthropic',   emoji: '🟠' },
  { agent: 'CCBot',               company: 'Common Crawl',emoji: '🔵' },
  { agent: 'anthropic-ai',        company: 'Anthropic',   emoji: '🟠' },
  { agent: 'Googlebot',           company: 'Google',      emoji: '🔴' },
  { agent: 'Google-Extended',     company: 'Google AI',   emoji: '🔴' },
  { agent: 'PerplexityBot',       company: 'Perplexity',  emoji: '🟣' },
  { agent: 'Bytespider',          company: 'ByteDance',   emoji: '⚫' },
  { agent: 'meta-externalagent',  company: 'Meta AI',     emoji: '🔵' },
  { agent: 'Applebot',            company: 'Apple',       emoji: '⚪' },
  { agent: 'cohere-ai',           company: 'Cohere',      emoji: '🟡' },
]

// ── Parse robots.txt into a usable structure ───────────────────────────────
// robots.txt looks like this:
//
// User-agent: GPTBot
// Disallow: /
//
// User-agent: Googlebot
// Allow: /
//
// We need to extract rules for each user-agent
function parseRobotsTxt(text) {
  const results = {}
  const lines = text.split('\n').map(l => l.trim())

  let currentAgents = []

  for (const line of lines) {
    // Skip comments
    if (line.startsWith('#') || line === '') {
      currentAgents = []
      continue
    }

    // Detect User-agent lines
    if (line.toLowerCase().startsWith('user-agent:')) {
      const agent = line.split(':')[1].trim()
      currentAgents.push(agent)
      if (!results[agent]) {
        results[agent] = { disallows: [], allows: [] }
      }
      continue
    }

    // Detect Disallow lines
    if (line.toLowerCase().startsWith('disallow:')) {
      const path = line.split(':')[1]?.trim()
      currentAgents.forEach(agent => {
        if (!results[agent]) results[agent] = { disallows: [], allows: [] }
        if (path) results[agent].disallows.push(path)
      })
      continue
    }

    // Detect Allow lines
    if (line.toLowerCase().startsWith('allow:')) {
      const path = line.split(':')[1]?.trim()
      currentAgents.forEach(agent => {
        if (!results[agent]) results[agent] = { disallows: [], allows: [] }
        if (path) results[agent].allows.push(path)
      })
    }
  }

  return results
}

// ── Check if a specific crawler is blocked ────────────────────────────────
// A crawler is blocked if:
// 1. It has an explicit "Disallow: /" rule (blocked from everything)
// 2. OR the wildcard "*" agent has "Disallow: /" and the crawler has no explicit rule
function isCrawlerBlocked(parsed, agentName) {
  const agentKey = Object.keys(parsed).find(
    k => k.toLowerCase() === agentName.toLowerCase()
  )

  if (agentKey) {
    const rules = parsed[agentKey]
    // Explicitly blocked from root = fully blocked
    if (rules.disallows.includes('/')) return 'blocked'
    // Has rules but not fully blocked
    if (rules.disallows.length > 0) return 'partial'
    return 'allowed'
  }

  // No explicit rule — check wildcard
  const wildcardKey = Object.keys(parsed).find(k => k === '*')
  if (wildcardKey) {
    const rules = parsed[wildcardKey]
    if (rules.disallows.includes('/')) return 'blocked'
    if (rules.disallows.length > 0) return 'partial'
  }

  // No rule at all = allowed by default (robots.txt standard)
  return 'allowed'
}

// ── Fetch and analyse robots.txt for a hostname ───────────────────────────
async function analyseHostname(hostname) {
  // Check cache first so we don't fetch the same site repeatedly
  const cacheKey = `cache_${hostname}`
  const cached = await chrome.storage.local.get(cacheKey)

  if (cached[cacheKey]) {
    const { data, timestamp } = cached[cacheKey]
    // Cache for 1 hour
    if (Date.now() - timestamp < 60 * 60 * 1000) {
      console.log('[cache hit]', hostname)
      return data
    }
  }

  try {
    console.log('[fetching]', `https://${hostname}/robots.txt`)
    const response = await fetch(`https://${hostname}/robots.txt`)

    if (!response.ok) {
      return { error: 'No robots.txt found', hostname }
    }

    const text = await response.text()
    const parsed = parseRobotsTxt(text)

    // Build result for each known AI crawler
    const crawlers = AI_CRAWLERS.map(crawler => ({
      ...crawler,
      status: isCrawlerBlocked(parsed, crawler.agent)
    }))

    const data = {
      hostname,
      crawlers,
      rawRobots: text,
      fetchedAt: new Date().toISOString()
    }

    // Save to cache
    await chrome.storage.local.set({
      [cacheKey]: { data, timestamp: Date.now() }
    })

    return data

  } catch (err) {
    console.error('[error]', err)
    return { error: 'Could not fetch robots.txt', hostname }
  }
}

// ── Listen for messages from content.js and popup.js ──────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {

  // content.js tells us a page was visited — analyse it and cache it
  if (message.type === 'PAGE_VISITED') {
    console.log('[page visited]', message.hostname)
    analyseHostname(message.hostname)
    return
  }

  // popup.js asks for the result for a specific hostname
  if (message.type === 'GET_ANALYSIS') {
    analyseHostname(message.hostname).then(sendResponse)
    return true // keeps the message channel open for async response
  }
}) 