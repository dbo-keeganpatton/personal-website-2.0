// Seasonal themes, switched on by date in the visitor's browser.
//
// Pages are prerendered at build time, so the server can't pick the theme: it would stay frozen at whatever was right on
// deploy day. Instead the root layout inlines `seasonScript` in <head>. It sets `data-season` on <html> before the first
// paint and re-checks every 30 seconds, so a tab left open changes over too. app/season.css does the rest.
//
// Dates are US Central, whatever the visitor's own time zone. `start` is included, `end` is not.
// Each run is listed by hand (Easter moves, and the Central offset changes with daylight saving: -06:00 in winter,
// -05:00 from mid-March to early November). Add rows to keep it going past 2028.
const SCHEDULE = [
    { season: 'christmas',    start: '2026-12-24T00:00:00-06:00', end: '2026-12-31T00:00:00-06:00' },
    { season: 'new-year',     start: '2026-12-31T00:00:00-06:00', end: '2027-01-03T00:00:00-06:00' },

    // 2027: Valentine's Feb 10-14, St. Patrick's Mar 14-17, Easter is Mar 28 (Mon Mar 22 - Easter Monday), July 4th Jun 30 - Jul 5
    { season: 'valentines',   start: '2027-02-10T00:00:00-06:00', end: '2027-02-15T00:00:00-06:00' },
    { season: 'st-patricks',  start: '2027-03-14T00:00:00-06:00', end: '2027-03-18T00:00:00-05:00' },
    { season: 'easter',       start: '2027-03-22T00:00:00-05:00', end: '2027-03-30T00:00:00-05:00' },
    { season: 'july-4',       start: '2027-06-30T00:00:00-05:00', end: '2027-07-06T00:00:00-05:00' },

    // 2028: Easter is Apr 16
    { season: 'valentines',   start: '2028-02-10T00:00:00-06:00', end: '2028-02-15T00:00:00-06:00' },
    { season: 'st-patricks',  start: '2028-03-14T00:00:00-05:00', end: '2028-03-18T00:00:00-05:00' },
    { season: 'easter',       start: '2028-04-10T00:00:00-05:00', end: '2028-04-18T00:00:00-05:00' },
    { season: 'july-4',       start: '2028-06-30T00:00:00-05:00', end: '2028-07-06T00:00:00-05:00' },
]

const windows = SCHEDULE.map(({ season, start, end }) => [season, Date.parse(start), Date.parse(end)])

// `current` tracks the scheduled season, not the attribute, so a value set by hand in the console (to preview a theme)
// stays until the next real changeover.
export const seasonScript = `(function () {
    var windows = ${JSON.stringify(windows)}
    var root = document.documentElement
    var current = ''
    function check() {
        var now = Date.now()
        var match = windows.filter(function (w) { return now >= w[1] && now < w[2] })[0]
        var next = match ? match[0] : ''
        if (next === current) return
        current = next
        if (next) root.setAttribute('data-season', next)
        else root.removeAttribute('data-season')
    }
    check()
    setInterval(check, 30000)
    document.addEventListener('visibilitychange', check)
})()`
