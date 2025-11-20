// ============================================
// CONFIGURATION - EDIT THESE VALUES
// ============================================

const CONFIG = {
  // The website you want to monitor (without http/https)
  targetUrl: "downdetectorsdowndetectorsdowndetectorsdowndetector.com",

  // Your Globalping API token (optional)
  // Leave empty for unauthenticated requests (uses end user's IP for rate limiting)
  apiKey: "",

  // How often to check (in milliseconds)
  checkInterval: 10 * 60 * 1000, // 10 minutes

  // Regions to monitor (Globalping location identifiers)
  locations: [
    { continent: "NA", city: "New York, USA" },
    { continent: "NA", city: "Los Angeles, USA" },
    { continent: "EU", city: "London, UK" },
    { continent: "EU", city: "Frankfurt, Germany" },
    { continent: "AS", city: "Tokyo, Japan" },
    { continent: "AS", city: "Singapore" },
    { continent: "OC", city: "Sydney, Australia" },
    { continent: "SA", city: "São Paulo, Brazil" },
  ],
}

// ============================================
// APPLICATION STATE
// ============================================

const state = {
  results: [],
  lastCheck: null,
  checkTimer: null,
}

// ============================================
// API FUNCTIONS
// ============================================

async function createMeasurement(location) {
  const headers = {
    "Content-Type": "application/json",
  }

  // Add authentication if token is provided
  if (CONFIG.apiKey) {
    headers["Authorization"] = `Bearer ${CONFIG.apiKey}`
  }

  const requestBody = {
    type: "http",
    target: CONFIG.targetUrl, // Remove https:// prefix
    locations: [
      {
        continent: location.continent, // Changed from 'region' to 'continent'
        limit: 1,
      },
    ],
    measurementOptions: {
      request: {
        method: "GET",
      },
    },
  }


  try {
    const response = await fetch("https://api.globalping.io/v1/measurements", {
      method: "POST",
      headers: headers,
      body: JSON.stringify(requestBody),
    })

    const responseText = await response.text()

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} - ${responseText}`)
    }

    const data = JSON.parse(responseText)
    return data.id
  } catch (error) {
    return null
  }
}

async function getMeasurementResult(measurementId) {
  const headers = {}

  if (CONFIG.apiKey) {
    headers["Authorization"] = `Bearer ${CONFIG.apiKey}`
  }

  try {
    const response = await fetch(`https://api.globalping.io/v1/measurements/${measurementId}`, {
      headers: headers,
    })

    if (!response.ok) {
      throw new Error(`API Error: ${response.status}`)
    }

    const data = await response.json()
    return data
  } catch (error) {
    console.error("Error fetching measurement result:", error)
    return null
  }
}

async function checkLocation(location) {
  // Create measurement
  const measurementId = await createMeasurement(location)

  if (!measurementId) {
    return {
      location: location.city,
      status: "down",
      statusCode: null,
      latency: null,
      error: "Failed to create measurement",
    }
  }

  // Wait a bit for the measurement to complete
  await new Promise((resolve) => setTimeout(resolve, 3000))

  // Get results (try up to 3 times with delays)
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await getMeasurementResult(measurementId)

    if (result && result.status === "finished" && result.results && result.results.length > 0) {
      const measurement = result.results[0].result

      if (measurement.statusCode) {
        const statusCode = measurement.statusCode
        const latency = Math.round(measurement.timings?.total || 0)

        return {
          location: location.city,
          status: statusCode >= 200 && statusCode < 400 ? "up" : "down",
          statusCode: statusCode,
          latency: latency,
          error: null,
        }
      } else if (measurement.error) {
        return {
          location: location.city,
          status: "down",
          statusCode: null,
          latency: null,
          error: measurement.error,
        }
      }
    }

    // Wait before retrying
    if (attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
  }

  return {
    location: location.city,
    status: "down",
    statusCode: null,
    latency: null,
    error: "Timeout",
  }
}

// ============================================
// UI UPDATE FUNCTIONS
// ============================================

function updateUI(results) {
  const checksTable = document.getElementById("checksTable")
  const lastChecked = document.getElementById("lastChecked")
  const statusBanner = document.getElementById("statusBanner")
  const bannerTitle = document.getElementById("bannerTitle")
  const bannerMessage = document.getElementById("bannerMessage")
  const infoBanner = document.getElementById("infoBanner")
  if (infoBanner && results.some((r) => r.status !== "loading")) {
    infoBanner.style.display = "none"
  }

  // Update last checked time
  const now = new Date()
  lastChecked.textContent = now.toLocaleString("en-US", {
    month: "numeric",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  })

  // Count operational vs issues
  const operational = results.filter((r) => r.status === "up").length
  const total = results.length

  // Update status banner
  if (operational === total) {
    statusBanner.className = "status-banner"
    bannerTitle.textContent = "All Systems Operational"
    bannerMessage.textContent = `Downdetector's Downdetector's Downdetector is responding normally.`
  } else if (operational === 0) {
    statusBanner.className = "status-banner error"
    bannerTitle.textContent = "Major Outage"
    bannerMessage.textContent = `Downdetector's Downdetector's Downdetector is not responding from any location.`
  } else {
    statusBanner.className = "status-banner error"
    bannerTitle.textContent = "Partial Outage"
    bannerMessage.textContent = `Downdetector's Downdetector's Downdetector is experiencing issues in some regions.`
  }

  // Update checks table
  checksTable.innerHTML = results
    .map(
      (result) => `
    <div class="table-row">
      <div class="col-location">${result.location}</div>
      <div class="col-status">
        <span class="status-indicator ${result.status}"></span>
        <span class="status-text">${result.status === "up" ? "Up" : result.status === "down" ? "Down" : "Checking"}</span>
      </div>
      <div class="col-http">${result.statusCode || "-"}</div>
      <div class="col-latency">${result.latency ? result.latency + " ms" : "-"}</div>
    </div>
  `,
    )
    .join("")
}

// ============================================
// MAIN CHECK FUNCTION
// ============================================

async function performChecks() {
  const checksTable = document.getElementById("checksTable")

  // Show loading state
  checksTable.innerHTML = CONFIG.locations
    .map(
      (loc) => `
    <div class="table-row loading-row">
      <div class="col-location">${loc.city}</div>
      <div class="col-status">
        <span class="status-indicator"></span>
        <span class="status-text">Checking...</span>
      </div>
      <div class="col-http">-</div>
      <div class="col-latency">-</div>
    </div>
  `,
    )
    .join("")

  const results = []

  // Check all locations sequentially to avoid rate limiting
  for (const location of CONFIG.locations) {
    const result = await checkLocation(location)
    results.push(result)

    // Small delay between checks
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  state.results = results
  state.lastCheck = new Date()
  updateUI(results)

  // Schedule next check
  if (state.checkTimer) {
    clearTimeout(state.checkTimer)
  }
  state.checkTimer = setTimeout(performChecks, CONFIG.checkInterval)
}

// ============================================
// INITIALIZATION
// ============================================

function init() {
  // Update target URL in footer
  document.getElementById("targetUrl").href = `https://${CONFIG.targetUrl}/`
  document.getElementById("targetUrl").textContent = CONFIG.targetUrl

  document.getElementById("refreshButton").addEventListener("click", () => {
    performChecks()
  })

  // Start first check immediately
  performChecks()
}

// Start when page loads
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init)
} else {
  init()
}
