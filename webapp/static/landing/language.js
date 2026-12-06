(() => {
    const codes = ['en', 'fr', 'es', 'de', 'it']
    const key = 'projectbaser-public-language'
    const menu = document.querySelector('[data-market-menu]')
    if (!menu) return
    const locale = menu.getAttribute('data-market-menu')
    const route = (code) => (code === 'en' ? '/' : '/' + code + '/') + location.search + location.hash
    menu.addEventListener('click', (event) => {
        const anchor = event.target.closest('a[data-language]')
        if (!anchor || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        const code = anchor.dataset.language
        try { localStorage.setItem(key, code) } catch { /* Explicit paths work without storage. */ }
        event.preventDefault()
        location.assign(route(code))
    })
    if (locale !== 'en' || location.pathname !== '/') return
    // Legacy login returns to the bare origin. Hand OAuth/workspace callbacks to the application
    // before negotiating a public language; preserve callback state and anchor exactly.
    const query = new URLSearchParams(location.search)
    const fragment = new URLSearchParams(location.hash.slice(1))
    const oauth = [query, fragment].some(params => params.has('state') && (params.has('code') || params.has('error')))
    if (oauth || query.has('scale_workspace_code')) {
        location.replace('/team/0' + location.search + location.hash)
        return
    }
    const choosePublic = () => {
        let saved
        try { saved = localStorage.getItem(key) } catch { /* Fall through to the browser languages. */ }
        let selected = codes.includes(saved) ? saved : undefined
        if (!selected) {
            selected = (navigator.languages || [navigator.language]).map(tag => tag.toLowerCase().split('-')[0]).find(code => codes.includes(code))
        }
        if (selected && selected !== 'en') location.replace(route(selected))
    }
    let token
    let team
    try {
        token = localStorage.getItem('focalboardSessionId')
        team = localStorage.getItem('focalboardTeamId')
    } catch { /* Public visits do not require a local account. */ }
    if (!token) { choosePublic(); return }
    // A valid existing board session retains its original root-to-team behavior.
    fetch('/api/v2/users/me', { headers: { Authorization: 'Bearer ' + token, 'X-Requested-With': 'XMLHttpRequest' }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2500) })
        .then(async response => {
            if (response.ok && (await response.json()).id) {
                location.replace('/team/' + encodeURIComponent(team || '0') + location.search + location.hash)
            } else { choosePublic() }
        }).catch(choosePublic)
})()
